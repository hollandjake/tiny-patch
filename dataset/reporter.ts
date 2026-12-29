import { mkdir } from "node:fs/promises";
import * as path from "node:path";
import { $ } from "bun";
import { Chart, Legend, LinearScale, LineElement, PointElement, ScatterController, Title, Tooltip } from "chart.js";
import { Canvas } from "skia-canvas";
import si from "systeminformation";
import type { Results } from "./runner.ts";
import { BASELINE, SOURCES } from "./sources.ts";

Chart.register(ScatterController, LinearScale, PointElement, LineElement, Title, Tooltip, Legend);

const RUNTIMES = [
    { name: "Node", command: ["node", "--experimental-strip-types", "--no-warnings"], color: "#2a78d6" },
    { name: "Bun", command: [process.execPath], color: "#c2410c" },
];

const measured: { name: string; version: string; color: string; results: Record<string, Results> }[] = [];
for (const { name, command, color } of RUNTIMES) {
    console.log(`Measuring on ${name}`);
    const version = (await $`${command[0]} --version`.text()).trim().replace(/^v/, "");
    const results = await $`${command} ${path.join(import.meta.dirname, "runner.ts")}`.json();
    measured.push({ name, version, color, results });
}

const docFile = Bun.file(path.join(__dirname, `results.md`));
await docFile.write("");
const docWriter = docFile.writer();
docWriter.write(`
# Results

This document outlines the performance of the different available algorithms against the
[JSON diff dataset](https://github.com/caohanyang/json_diff_rfc6902/tree/master/dataset)

## Results

Documented below is the performance of the different available algorithms against each dataset

Version 1.2.0 of tiny-patch is measured in the same run, to show how it has changed since. Differences of less than about 10% are noise.

`);

for (const source of SOURCES) {
    const [reference] = measured;
    const byRuntime = measured.map(({ name, color, results }) => ({ name, color, results: results[source] }));

    await mkdir(path.join(__dirname, `graphs/${source}`), { recursive: true });
    await generateChart(
        `Size of the computed patches for the dataset ${source}`,
        "Patch size(byte)",
        [{ name: "Patch size", color: "#000", results: toSeries(reference.results[source], "byteLength") }],
        path.join(__dirname, `graphs/${source}/size.svg`),
    );
    await generateChart(
        `Time to compute the patches for the dataset ${source}`,
        "Diff time(ms)",
        byRuntime.map(({ results, ...runtime }) => ({ ...runtime, results: toSeries(results, "duration", 1_000_000) })),
        path.join(__dirname, `graphs/${source}/duration.svg`),
    );

    const rows = Object.entries(toSeries(reference.results[source], "byteLength"))
        .map(([library, sizes]) => ({ library, size: mean(sizes) }))
        .sort((a, b) => a.size - b.size)
        .map(({ library, size }) => {
            const durations = byRuntime.map(({ results }) =>
                formatDurationString(mean(results[library].map((r) => r.duration))),
            );
            return `| ${library} | ${Math.floor(size)} | ${durations.join(" | ")} |`;
        });

    docWriter.write(`
### ${source}

| ![Size of the computed patches for the dataset ${source}](./graphs/${source}/size.svg) | ![Time to compute the patches for the dataset ${source}](./graphs/${source}/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | ${measured.map(({ name }) => `Diff-time Avg (${name})`).join(" | ")} |
| ------- | ---------------------- | ${measured.map(() => "------------------").join(" | ")} |
${rows.join("\n")}
`);
}

const cpuStats = await si.cpu();

await docWriter.write(
    `
## Hardware
- Manufacturer: ${cpuStats.manufacturer}
- Brand: ${cpuStats.brand}${cpuStats.speed > 0 ? `\n- Speed: ${cpuStats.speed}GHz` : ""}

## Runtimes
${measured.map(({ name, version }) => `- ${name}: ${version}`).join("\n")}
`,
);

await docWriter.end();

type Series = { name: string; color: string; results: Record<string, number[]> };

function toSeries(results: Results, key: "byteLength" | "duration", divisor = 1): Record<string, number[]> {
    return Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.map((r) => r[key] / divisor)]));
}

function mean(values: number[]): number {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

async function generateChart(title: string, unit: string, series: Series[], outPath: string) {
    const KEYS = Object.keys(series[0].results).filter((library) => library !== "rfc6902" && library !== BASELINE);
    const isComparison = series.length > 1;

    const canvas = new Canvas(100 * KEYS.length, 400);
    const chart = new Chart(canvas, {
        type: "scatter",
        plugins: [
            {
                id: "panelBackground",
                beforeDraw(chart: Chart) {
                    const { ctx, chartArea, width, height } = chart;
                    ctx.save();
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(0, 0, width, height);
                    if (chartArea) {
                        ctx.fillStyle = "#ebebeb";
                        ctx.fillRect(
                            chartArea.left,
                            chartArea.top,
                            chartArea.right - chartArea.left,
                            chartArea.bottom - chartArea.top,
                        );
                    }
                    ctx.restore();
                },
            },
        ],
        data: {
            datasets: [
                ...series.map(({ name, color, results }) => ({
                    label: name,
                    data: KEYS.flatMap((library, i) =>
                        results[library].map((y, j, all) => ({ x: i + 0.3 + (j / all.length) * 0.4, y })),
                    ),
                    pointRadius: 2,
                    pointBackgroundColor: isComparison ? `${color}99` : color,
                    pointBorderColor: isComparison ? `${color}99` : color,
                    order: 2,
                    normalized: true,
                })),
                ...series.map(({ name, color, results }) => ({
                    label: `${name} mean`,
                    data: KEYS.map((library, i) => ({ x: i + 0.5, y: mean(results[library]) })),
                    pointStyle: "rectRot",
                    pointRadius: 6,
                    backgroundColor: isComparison ? color : "#e41a1c",
                    borderColor: isComparison ? "#191919" : "#e41a1c",
                    order: 1,
                    normalized: true,
                })),
            ],
        },
        options: {
            responsive: false,
            plugins: {
                title: {
                    display: true,
                    text: title,
                    color: "#000",
                    font: { weight: "normal" },
                },
                legend: {
                    display: isComparison,
                    labels: {
                        color: "#000",
                        usePointStyle: true,
                        boxHeight: 6,
                        sort: (a, b) => (a.datasetIndex ?? 0) - (b.datasetIndex ?? 0),
                    },
                },
            },
            scales: {
                x: {
                    min: 0,
                    max: KEYS.length,
                    afterBuildTicks: (axis) => {
                        axis.ticks = KEYS.map((_, i) => ({ value: i + 0.5 }));
                    },
                    ticks: {
                        color: "#000",
                        callback: (value) => KEYS[Math.floor(Number(value))] ?? "",
                        minRotation: 0,
                        maxRotation: 0,
                        align: "center",
                        crossAlign: "center",
                        autoSkip: false,
                    },
                    grid: { color: "#ffffff" },
                    border: { display: false },
                    title: { display: false },
                },
                y: {
                    ticks: {
                        color: "#000",
                    },
                    grid: { color: "#ffffff" },
                    border: { display: false },
                    title: { display: true, text: unit, color: "#000" },
                },
            },
        },
    });

    try {
        return await canvas.toFile(outPath);
    } finally {
        chart.destroy();
    }
}

export function formatDurationString(durationNs: number) {
    const value = Math.floor(durationNs) / 1_000;
    return `${value}μs`;
}

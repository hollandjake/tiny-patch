import { mkdir } from "node:fs/promises";
import * as path from "node:path";
import { $ } from "bun";
import {
    BarController,
    BarElement,
    CategoryScale,
    Chart,
    Legend,
    LinearScale,
    LineElement,
    type Plugin,
    PointElement,
    ScatterController,
    Title,
    Tooltip,
} from "chart.js";
import { Canvas } from "skia-canvas";
import si from "systeminformation";
import type { SuiteResults } from "./fastJsonPatchSuite.ts";
import type { Results, SourceResults } from "./runner.ts";
import { SOURCES } from "./sources.ts";

Chart.register(
    BarController,
    BarElement,
    CategoryScale,
    ScatterController,
    LinearScale,
    PointElement,
    LineElement,
    Title,
    Tooltip,
    Legend,
);

const panelBackground: Plugin = {
    id: "panelBackground",
    beforeDraw({ ctx, chartArea, width, height }) {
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
};

const barValues: Plugin = {
    id: "barValues",
    afterDatasetsDraw(chart) {
        const { ctx, data } = chart;
        ctx.save();
        ctx.fillStyle = "#000";
        ctx.font = "10px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        for (const [i, dataset] of data.datasets.entries()) {
            for (const [j, bar] of chart.getDatasetMeta(i).data.entries()) {
                ctx.fillText(`${Math.round(dataset.data[j] as number)}`, bar.x, bar.y - 2);
            }
        }
        ctx.restore();
    },
};

const SUITE_COLORS: Record<string, string> = {
    "Fast-JSON-Patch": "#c2410c",
    "tiny-patch": "#a78bda",
    "tiny-patch (mutate)": "#7248b8",
    "tiny-patch (mutate, reusePatchValues)": "#3f2075",
};

const RUNTIMES = [
    { name: "Node", command: ["node", "--experimental-strip-types", "--no-warnings"], color: "#2a78d6" },
    { name: "Bun", command: [process.execPath], color: "#c2410c" },
];

const measured: {
    name: string;
    version: string;
    color: string;
    results: Record<string, SourceResults>;
    suite: SuiteResults;
}[] = [];
for (const { name, command, color } of RUNTIMES) {
    console.log(`Measuring on ${name}`);
    const version = (await $`${command[0]} --version`.text()).trim().replace(/^v/, "");
    const results = await $`${command} ${path.join(import.meta.dirname, "runner.ts")}`.json();
    const suite = await $`${command} ${path.join(import.meta.dirname, "fastJsonPatchSuite.ts")}`.json();
    measured.push({ name, version, color, results, suite });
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

`);

for (const source of SOURCES) {
    const [reference] = measured;
    const byRuntime = measured.map(({ name, color, results }) => ({ name, color, results: results[source].diff }));

    await mkdir(path.join(__dirname, `graphs/${source}`), { recursive: true });
    await generateChart(
        `Size of the computed patches for the dataset ${source}`,
        "Patch size(byte)",
        [{ name: "Patch size", color: "#000", results: toSeries(reference.results[source].diff, "byteLength") }],
        path.join(__dirname, `graphs/${source}/size.svg`),
    );
    await generateChart(
        `Time to compute the patches for the dataset ${source}`,
        "Diff time(ms)",
        byRuntime.map(({ results, ...runtime }) => ({ ...runtime, results: toSeries(results, "duration", 1_000_000) })),
        path.join(__dirname, `graphs/${source}/duration.svg`),
    );

    const rows = Object.entries(toSeries(reference.results[source].diff, "byteLength"))
        .map(([library, sizes]) => ({ library, size: mean(sizes) }))
        .sort((a, b) => a.size - b.size)
        .map(({ library, size }) => {
            const durations = byRuntime.map(({ results }) =>
                formatDurationString(mean(results[library].map((r) => r.duration))),
            );
            return `| ${library} | ${Math.floor(size)} | ${durations.join(" | ")} |`;
        });

    const applyRows = Object.entries(reference.results[source].apply)
        .map(([library, { mutates, durations }]) => ({ library, mutates, duration: mean(durations) }))
        .sort((a, b) => a.duration - b.duration)
        .map(({ library, mutates }) => {
            const durations = measured.map(({ results }) =>
                formatDurationString(mean(results[source].apply[library].durations)),
            );
            return `| ${library} | ${mutates ? "changed" : "copied"} | ${durations.join(" | ")} |`;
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

#### Applying the patches
Every library applies the patches that tiny-patch created. Libraries that copy the document leave the input as it was,
the others change it.

| Library | Input document | ${measured.map(({ name }) => `Apply-time Avg (${name})`).join(" | ")} |
| ------- | -------------- | ${measured.map(() => "------------------").join(" | ")} |
${applyRows.join("\n")}
`);
}

const cpuStats = await si.cpu();

await mkdir(path.join(__dirname, "graphs/Fast-JSON-Patch"), { recursive: true });
for (const { name, version, suite } of measured) {
    for (const group of ["apply", "diff"] as const) {
        await generateSuiteChart(
            `${group} on ${name} ${version}, ${cpuStats.manufacturer} ${cpuStats.brand}`,
            suite.filter((suiteCase) => suiteCase.group === group),
            path.join(__dirname, suiteChartPath(group, name)),
        );
    }
}

const suiteCharts = (["apply", "diff"] as const).map(
    (group) =>
        `| ${measured.map(({ name }) => `![Time per ${group} on ${name}](./${suiteChartPath(group, name)})`).join(" | ")} |`,
);
const suiteTables = measured.map(
    ({ name, suite }) => `### ${name}\n\n${suiteTable(suite, "apply")}\n\n${suiteTable(suite, "diff")}\n`,
);
docWriter.write(`
## The benchmarks of Fast-JSON-Patch

These are the [benchmarks](https://github.com/Starcounter-Jack/JSON-Patch/tree/master/test/spec) that Fast-JSON-Patch
uses for itself. The [README](../README.md#the-benchmarks-of-fast-json-patch) explains how they are run. Times are the
median per call, and the fastest is bold.

${suiteCharts[0]}
| ${measured.map(() => "---").join(" | ")} |
${suiteCharts[1]}

${suiteTables.join("\n")}`);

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

function suiteChartPath(group: SuiteResults[number]["group"], runtime: string): string {
    return `graphs/Fast-JSON-Patch/${group}-${runtime.toLowerCase()}.svg`;
}

function suiteTable(suite: SuiteResults, group: SuiteResults[number]["group"]): string {
    const cases = suite.filter((suiteCase) => suiteCase.group === group);
    const libraries = Object.keys(cases[0].durations);
    const rows = cases.map(({ name, durations }) => {
        const fastest = Math.min(...Object.values(durations));
        const cells = libraries.map((library) => {
            const text = `${Math.round(durations[library])} ns`;
            return durations[library] === fastest ? `**${text}**` : text;
        });
        return `| ${name} | ${cells.join(" | ")} |`;
    });
    return [
        `| Benchmark | ${libraries.join(" | ")} |`,
        `| --- | ${libraries.map(() => "---:").join(" | ")} |`,
        ...rows,
    ].join("\n");
}

function mean(values: number[]): number {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

async function generateSuiteChart(title: string, cases: SuiteResults, outPath: string) {
    const canvas = new Canvas(700, 400);
    const chart = new Chart(canvas, {
        type: "bar",
        plugins: [panelBackground, barValues],
        data: {
            labels: cases.map(({ name }) => wrapLabel(name.replace(" operation", ""))),
            datasets: Object.keys(cases[0].durations).map((library) => ({
                label: library,
                data: cases.map(({ durations }) => durations[library]),
                backgroundColor: SUITE_COLORS[library],
                borderColor: "#ebebeb",
                borderWidth: { left: 1, right: 1 },
                borderRadius: 3,
                categoryPercentage: 0.88,
                barPercentage: 1,
                maxBarThickness: 48,
            })),
        },
        options: {
            responsive: false,
            animation: false,
            plugins: {
                title: { display: true, text: title, color: "#000", font: { weight: "normal" } },
                legend: { labels: { color: "#000", boxWidth: 12, boxHeight: 12 } },
            },
            scales: {
                x: {
                    ticks: { color: "#000", maxRotation: 0, autoSkip: false },
                    grid: { display: false },
                    border: { display: false },
                },
                y: {
                    beginAtZero: true,
                    grace: "10%",
                    ticks: { color: "#000" },
                    grid: { color: "#ffffff" },
                    border: { display: false },
                    title: { display: true, text: "Time per call (ns), lower is better", color: "#000" },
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

function wrapLabel(text: string, length = 14): string[] {
    const lines = [""];
    for (const word of text.split(" ")) {
        const line = `${lines[lines.length - 1]} ${word}`.trim();
        if (line.length > length && line !== word) lines.push(word);
        else lines[lines.length - 1] = line;
    }
    return lines;
}

async function generateChart(title: string, unit: string, series: Series[], outPath: string) {
    const KEYS = Object.keys(series[0].results).filter((library) => library !== "rfc6902");
    const isComparison = series.length > 1;

    const canvas = new Canvas(100 * KEYS.length, 400);
    const chart = new Chart(canvas, {
        type: "scatter",
        plugins: [panelBackground],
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

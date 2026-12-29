import fs from "node:fs/promises";
import path from "node:path";
import jsonpatch from "fast-json-patch";
// @ts-expect-error
import jiff from "jiff";
// @ts-expect-error
import jdr from "json-diff-rfc6902";
// @ts-expect-error
import hashObject from "json-diff-rfc6902/lib/hashObject.js";
// @ts-expect-error
import json8 from "json8-patch";
import rfc6902 from "rfc6902";
// @ts-expect-error
import hashToNum from "string-hash";
import * as tinypatch from "tiny-patch";
import * as baseline from "tiny-patch-baseline";
import { BASELINE, SOURCES } from "./sources.ts";

hashObject.hash = (obj: unknown) => hashToNum(JSON.stringify(obj));

const ITERATIONS = 10;
const WARMUP_ROUNDS = 5;

type Algorithm = (a: any, b: any) => tinypatch.Patch;

const ALGORITHMS: Record<string, Algorithm> = {
    "tiny-patch": (a, b) => tinypatch.diff(a, b),
    "tiny-patch (minified)": (a, b) => tinypatch.diff(a, b, { transform: "minify" }),
    [BASELINE]: (a, b) => baseline.diff(a, b),
    JDR: (a, b) => jdr.diff(a, b),
    jiff: (a, b) => jiff.diff(a, b, { invertible: false }),
    "Fast-JSON-Patch": (a, b) => jsonpatch.compare(a, b) as any[],
    rfc6902: (a, b) => rfc6902.createPatch(a, b),
    "JSON8 patch": (a, b) => json8.diff(a, b),
};

export type Results = Record<string, { byteLength: number; duration: number }[]>;

async function readJson(file: string) {
    return JSON.parse(await fs.readFile(file, "utf8"));
}

async function run(source: (typeof SOURCES)[number]) {
    const dataDir = path.join(import.meta.dirname, source);

    const versions = (await fs.readdir(dataDir))
        .map((f) => Number(f.replace(/^new_(\d+).json$/, "$1")))
        .filter((v) => !Number.isNaN(v))
        .sort((a, b) => a - b);

    const results: Results = Object.fromEntries(Object.keys(ALGORITHMS).map((a) => [a, []]));

    const documents = await Promise.all(versions.map((v) => readJson(path.join(dataDir, `new_${v}.json`))));

    for (const fn of Object.values(ALGORITHMS)) {
        for (let round = 0; round < WARMUP_ROUNDS; round++) {
            for (let i = 0; i < documents.length - 1; i++) fn(documents[i], documents[i + 1]);
        }
    }

    for (let i = 0; i < documents.length - 1; i++) {
        const [f_old, f_new] = [documents[i], documents[i + 1]];

        const algorithms = Object.entries(ALGORITHMS);
        const first = i % algorithms.length;
        for (const [algorithm, fn] of [...algorithms.slice(first), ...algorithms.slice(0, first)]) {
            const start = process.hrtime.bigint();
            for (let i = 0; i < ITERATIONS; i++) fn(f_old, f_new);
            const end = process.hrtime.bigint();
            const duration = Number(end - start) / ITERATIONS;

            const byteLength = Buffer.byteLength(JSON.stringify(fn(f_old, f_new)), "utf8");

            results[algorithm].push({ byteLength, duration });
        }
    }

    return results;
}

const resultsBySource: Partial<Record<(typeof SOURCES)[number], Results>> = {};
for (const source of SOURCES) resultsBySource[source] = await run(source);
console.log(JSON.stringify(resultsBySource));

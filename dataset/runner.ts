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
import { SOURCES } from "./sources.ts";

hashObject.hash = (obj: unknown) => hashToNum(JSON.stringify(obj));

const ITERATIONS = 10;
const WARMUP_ROUNDS = 5;

type Algorithm = (a: any, b: any) => tinypatch.Patch;

const ALGORITHMS: Record<string, Algorithm> = {
    "tiny-patch": (a, b) => tinypatch.diff(a, b),
    "tiny-patch (minified)": (a, b) => tinypatch.diff(a, b, { transform: "minify" }),
    JDR: (a, b) => jdr.diff(a, b),
    jiff: (a, b) => jiff.diff(a, b, { invertible: false }),
    "Fast-JSON-Patch": (a, b) => jsonpatch.compare(a, b) as any[],
    rfc6902: (a, b) => rfc6902.createPatch(a, b),
    "JSON8 patch": (a, b) => json8.diff(a, b),
};

const APPLIERS: Record<string, { mutates: boolean; apply: (document: any, patch: any) => unknown }> = {
    "tiny-patch": { mutates: false, apply: (document, patch) => tinypatch.apply(document, patch) },
    "tiny-patch (mutate)": {
        mutates: true,
        apply: (document, patch) => tinypatch.apply(document, patch, { mutate: true }),
    },
    "tiny-patch (mutate, reusePatchValues)": {
        mutates: true,
        apply: (document, patch) => tinypatch.apply(document, patch, { mutate: true, reusePatchValues: true }),
    },
    jiff: { mutates: false, apply: (document, patch) => jiff.patch(patch, document) },
    "jiff (patchInPlace)": { mutates: true, apply: (document, patch) => jiff.patchInPlace(patch, document) },
    "Fast-JSON-Patch": {
        mutates: false,
        apply: (document, patch) => jsonpatch.applyPatch(document, patch, false, false).newDocument,
    },
    "Fast-JSON-Patch (mutateDocument)": {
        mutates: true,
        apply: (document, patch) => jsonpatch.applyPatch(document, patch).newDocument,
    },
    rfc6902: {
        mutates: true,
        apply: (document, patch) => {
            rfc6902.applyPatch(document, patch);
            return document;
        },
    },
    "JSON8 patch": { mutates: true, apply: (document, patch) => json8.apply(document, patch).doc },
};

export type Results = Record<string, { byteLength: number; duration: number }[]>;
export type ApplyResults = Record<string, { mutates: boolean; durations: number[] }>;
export type SourceResults = { diff: Results; apply: ApplyResults };

async function readJson(file: string) {
    return JSON.parse(await fs.readFile(file, "utf8"));
}

async function run(source: (typeof SOURCES)[number]): Promise<SourceResults> {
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

    return { diff: results, apply: runApply(documents) };
}

function runApply(documents: any[]): ApplyResults {
    const appliers = Object.entries(APPLIERS);
    const results: ApplyResults = Object.fromEntries(
        appliers.map(([name, { mutates }]) => [name, { mutates, durations: [] }]),
    );
    const changes = documents.slice(0, -1).map((from, i) => ({
        from: JSON.stringify(from),
        patch: JSON.stringify(tinypatch.diff(from, documents[i + 1])),
        to: documents[i + 1],
    }));

    for (let round = -WARMUP_ROUNDS; round < 1; round++) {
        for (const [i, { from, patch, to }] of changes.entries()) {
            const first = i % appliers.length;
            for (const [name, { apply }] of [...appliers.slice(first), ...appliers.slice(0, first)]) {
                const inputs = Array.from({ length: ITERATIONS }, () => [JSON.parse(from), JSON.parse(patch)]);
                let result: unknown;

                const start = process.hrtime.bigint();
                for (const [document, operations] of inputs) result = apply(document, operations);
                const end = process.hrtime.bigint();

                if (!tinypatch.deepEquals(result as tinypatch.Json, to)) throw new Error(`${name}: wrong result`);
                if (round === 0) results[name].durations.push(Number(end - start) / ITERATIONS);
            }
        }
    }

    return results;
}

const resultsBySource: Partial<Record<(typeof SOURCES)[number], SourceResults>> = {};
for (const source of SOURCES) resultsBySource[source] = await run(source);
console.log(JSON.stringify(resultsBySource));

import { test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import * as fc from "fast-check";
import { applyPatch } from "rfc6902";
import type { Json, Maxi } from "../src";

const { FUZZ_SEED, FUZZ_PATH, FUZZ_REPORTS, FUZZ_SECONDS = "10" } = process.env;

const seed = FUZZ_SEED === undefined ? Date.now() | 0 : Number(FUZZ_SEED);
console.log(`FUZZ_SEED=${seed}`);

function saveReport(name: string, error: unknown): void {
    if (FUZZ_REPORTS === undefined) return;
    const { message, cause } = error as Error;
    const path = /path: "([^"]+)"/.exec(message)?.[1];
    const file = relative(process.cwd(), Bun.main);
    const replay = `FUZZ_SEED=${seed} FUZZ_PATH="${path}" bun test ./${file} -t "${name}"`;
    writeFileSync(
        join(FUZZ_REPORTS, `${Bun.hash(name)}.json`),
        JSON.stringify({ name, replay, message, cause: `${cause}` }),
    );
}

export const fuzz = <T>(name: string, property: fc.Property<T>) =>
    test(
        name,
        async () => {
            try {
                await fc.assert(property, {
                    seed,
                    numRuns: Number.POSITIVE_INFINITY,
                    plugins: [fc.interruptAfterTimeLimit(Number(FUZZ_SECONDS) * 1000)],
                    ...(FUZZ_PATH !== undefined && { path: FUZZ_PATH, endOnFailure: true }),
                });
            } catch (error) {
                saveReport(name, error);
                throw error;
            }
        },
        2 ** 31 - 1,
    );

const KEYS = ["a", "b", "c", "id", "0", "1", "10", "-", "", "/", "~", "~1", "constructor", "toString"];
const anyKey = fc.oneof(
    { weight: 9, arbitrary: fc.constantFrom(...KEYS) },
    { weight: 1, arbitrary: fc.string({ unit: "binary", maxLength: 4 }).filter((key) => key !== "__proto__") },
);

const primitive = fc.oneof(
    { weight: 6, arbitrary: fc.constantFrom<Json>(null, true, false, 0, 1, 2, "", "a", "b6", "dp") },
    { weight: 1, arbitrary: fc.double({ noNaN: true, noDefaultInfinity: true }).map((number) => number + 0) },
    { weight: 1, arbitrary: fc.string({ unit: "binary" }) },
);

const toObject = (entries: [string, Json][]): Json => Object.fromEntries(entries);

export const json: fc.Arbitrary<Json> = fc.letrec<{ json: Json }>((tie) => ({
    json: fc.oneof(
        { depthSize: "small", withCrossShrink: true },
        primitive,
        fc.array(tie("json"), { maxLength: 12 }),
        fc.array(fc.tuple(anyKey, tie("json")), { maxLength: 12 }).map(toObject),
        fc.array(fc.record({ id: fc.nat(4), a: primitive }, { noNullPrototype: true }), { maxLength: 12 }),
    ),
})).json;

const encode = (key: string) => key.replaceAll("~", "~0").replaceAll("/", "~1");
const pointer = fc.array(anyKey, { minLength: 1, maxLength: 3 }).map((keys) => `/${keys.map(encode).join("/")}`);

export const operationAt = (path: fc.Arbitrary<string>, value: fc.Arbitrary<Json>): fc.Arbitrary<Maxi.Op> =>
    fc.oneof(
        fc.record({ op: fc.constant("add" as const), path, value }),
        fc.record({ op: fc.constant("remove" as const), path }),
        fc.record({ op: fc.constant("replace" as const), path, value }),
        fc.record({ op: fc.constant("move" as const), from: path, path }),
        fc.record({ op: fc.constant("copy" as const), from: path, path }),
        fc.record({ op: fc.constant("test" as const), path, value }),
    );

export const operation = operationAt(pointer, json);

export interface Change {
    from: Json;
    patch: Maxi.Op[];
    to: Json;
}

export function applyReference(document: Json, op: Maxi.Op): boolean {
    try {
        return applyPatch(document, [op])[0] === null;
    } catch {
        return false;
    }
}

const MAX_COPIES = 8;

export function keepValid(from: Json, candidates: Maxi.Op[]): Change {
    const to = structuredClone(from);
    let copies = 0;
    const patch = candidates.filter((op) => {
        if (op.op === "copy" && ++copies > MAX_COPIES) return false;
        return applyReference(to, op);
    });
    return { from, patch, to };
}

export const change: fc.Arbitrary<Change> = fc
    .tuple(json, fc.array(operation, { maxLength: 150, size: "max" }))
    .map(([from, candidates]) => keepValid(from, candidates));

const row = fc.constantFrom<(i: number) => Json>(
    (i) => i,
    (i) => i % 7,
    (i) => ({ id: i, a: i % 3 }),
);

export const longListChange: fc.Arbitrary<Change> = row.chain((createRow) =>
    fc
        .tuple(
            fc.integer({ min: 4090, max: 5000 }),
            fc.array(
                operationAt(
                    fc.nat(5000).map((i) => `/${i}`),
                    primitive,
                ),
                { maxLength: 200, size: "max" },
            ),
            fc.boolean(),
        )
        .map(([length, candidates, isSorted]) => {
            const index = ({ path }: Maxi.Op) => Number(path.slice(1));
            if (isSorted) candidates.sort((a, b) => index(a) - index(b));
            return keepValid(
                Array.from({ length }, (_, i) => createRow(i)),
                candidates,
            );
        }),
);

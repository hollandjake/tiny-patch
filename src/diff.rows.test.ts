import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { diff } from "./diff";
import type { Json, JsonObject } from "./types";

const COUNT = 20;
const rowsOf = (row: (i: number) => Json) => Array.from({ length: COUNT }, (_, i) => row(i));

const countReads = (rows: JsonObject[], key: string) => {
    const counter = { reads: 0, rows };
    counter.rows = rows.map((row) => {
        const value = row[key];
        return Object.defineProperty({ ...row }, key, {
            enumerable: true,
            get() {
                counter.reads++;
                return value;
            },
        });
    });
    return counter;
};

describe("diff of a list where many rows changed", () => {
    const replaces = (key: string, value: (i: number) => Json) =>
        rowsOf((i) => ({ op: "replace", path: `/${i}/${key}`, value: value(i) }));

    test.for([
        ["a unique first key", (i: number) => ({ id: i, kind: "x" })],
        ["a unique later key", (i: number) => ({ kind: "x", tags: ["t"], id: `row ${i}` })],
        ["no unique key", (i: number) => ({ a: i % 5, b: Math.floor(i / 5) })],
        ["long unique strings", (i: number) => ({ text: `${"long ".repeat(20)}${i}` })],
        ["keys that rows inherit", (i: number) => ({ constructor: i, toString: "x" })],
    ] as [string, (i: number) => JsonObject][])("edits rows with %s in place", ([, row]) => {
        const from = rowsOf((i) => ({ ...row(i), edited: false }));
        const to = rowsOf((i) => ({ ...row(i), edited: true }));

        expect(diff(from, to)).toEqual(replaces("edited", () => true) as never);
    });

    test("does not read the other values again when a key tells the rows apart", () => {
        const from = countReads(rowsOf((i) => ({ id: i, edited: false, text: "same" })) as JsonObject[], "text");
        const to = countReads(rowsOf((i) => ({ id: i, edited: true, text: "same" })) as JsonObject[], "text");
        diff(from.rows, to.rows);

        expect(from.reads).toBe(COUNT);
        expect(to.reads).toBe(COUNT);
    });

    test("still finds a row that moved while all others were edited", () => {
        const from = rowsOf((i) => ({ id: i, v: 0 })) as JsonObject[];
        const to = from.map((row): JsonObject => ({ ...row, v: 1 }));
        to[COUNT - 1] = { id: COUNT - 2, v: 0 };
        to[COUNT - 2] = { id: COUNT - 1, v: 0 };
        const patch = diff(from, to);

        expect(patch.filter(({ op }) => op === "move")).toHaveLength(1);
        expect(patch).toHaveLength(COUNT - 1);
        expect(apply(from, patch)).toEqual(to);
    });

    test.for([
        [
            "rows that share a value but differ",
            rowsOf((i) => ({ id: i === 19 ? 18 : i, v: i })),
            rowsOf((i) => ({ id: i, v: -1 - i })),
        ],
        [
            "rows of different types",
            rowsOf((i) => (i % 3 === 0 ? i : { id: i })),
            rowsOf((i) => (i % 4 === 0 ? [i] : { id: -i - 1 })),
        ],
        [
            "rows without the key",
            rowsOf((i): JsonObject => (i === 9 ? {} : { id: i })),
            rowsOf((i) => ({ id: i + 0.5 })),
        ],
        ["arrays", rowsOf((i) => [i]), rowsOf((i) => [i + 0.5])],
        ["removed rows", rowsOf((i) => ({ id: i, v: 0 })), rowsOf((i) => ({ id: i, v: 1 })).slice(0, 15)],
    ] as [string, Json[], Json[]][])("round-trips %s", ([, from, to]) => {
        expect(apply(from, diff(from, to))).toEqual(to);
    });
});

import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { deepEquals } from "./deepEquals";
import { diff } from "./diff";
import type { Json } from "./types";

const nest = (depth: number, before: Json[], bottom: Json, after: Json[]): Json => {
    let value = bottom;
    for (let i = 0; i < depth; i++) value = [...before, value, ...after];
    return value;
};

const countReads = (values: Json[]) => {
    const counter = { reads: 0, values };
    counter.values = new Proxy(values, {
        get(target, key) {
            if (key === "0") counter.reads++;
            return Reflect.get(target, key);
        },
    });
    return counter;
};

describe("diff of deeply nested arrays", () => {
    test("does not read the innermost values more often when they are nested deeper", () => {
        const readsAt = (depth: number) => {
            const from = countReads([1, 2, 3, "old"]);
            const to = countReads([1, 2, 3, "new"]);
            diff(nest(depth, [0], from.values, []), nest(depth, [1], to.values, [1]));
            return from.reads + to.reads;
        };

        expect(readsAt(200)).toBe(readsAt(20));
    });

    test.for([1, 4, 5, 6, 40, 300])("edits below %i shifted levels", (depth) => {
        const from = nest(depth, [0], [1, { a: [1, [2]] }, "old"], []);
        const to = nest(depth, [1], [1, { a: [1, [2]] }, "new"], [1]);
        const patch = diff(from, to);

        expect(patch).toContainEqual({ op: "replace", path: `${"/1".repeat(depth)}/2`, value: "new" });
        expect(apply(from, patch)).toEqual(to);
    });

    test("only looks for moves within the same array element", () => {
        const shared = { big: [1, 2, 3] };
        const from: Json = [{ a: shared, k: 1 }, { k: 2 }];
        const to: Json = [{ k: 1 }, { b: shared, k: 2 }];

        expect(diff(from, to)).toEqual([
            { op: "remove", path: "/0/a" },
            { op: "add", path: "/1/b", value: { big: [1, 2, 3] } },
        ]);
        expect(diff([[{ a: shared }, 1]], [[{ b: shared }, 1]])).toEqual([
            { op: "move", from: "/0/0/a", path: "/0/0/b" },
        ]);
    });

    test("finds moves in an element after many operations in earlier ones", () => {
        const flags = (from: number) => Array.from({ length: 100 }, (_, i) => from + i);
        const from: Json = [flags(0), Object.fromEntries(flags(0).map((n) => [`old${n}`, n]))];
        const to: Json = [flags(500), Object.fromEntries(flags(0).map((n) => [`new${n}`, n]))];
        const patch = diff(from, to);

        expect(patch.filter(({ op }) => op === "move")).toHaveLength(100);
        expect(apply(from, patch)).toEqual(to);
    });

    test("tells apart nested values that share a hash in the exported function", () => {
        const from: Json = [[[], []], [], [[], []]];
        const to: Json = [[], [[], []], [[[]]]];

        expect(diff(from, to)).toEqual([
            { op: "remove", path: "/0" },
            { op: "add", path: "/2", value: [[[]]] },
        ]);
    });

    test("finds a rename at every level", () => {
        const wrap = (depth: number, key: string) => {
            let value: Json = { [key]: 0.5 };
            for (let i = 1; i < depth; i++) value = { child: value, [key]: i };
            return value;
        };
        const from = wrap(100, "old");
        const to = wrap(100, "new");
        const patch = diff(from, to);

        expect(patch).toHaveLength(100);
        expect(patch.every(({ op }) => op === "move")).toBe(true);
        expect(patch[0]).toEqual({
            op: "move",
            from: `${"/child".repeat(99)}/old`,
            path: `${"/child".repeat(99)}/new`,
        });
        expect(apply(from, patch)).toEqual(to);
    });

    test.for([10, 100])("moves values from %i objects into one", (count) => {
        const entries = <T>(f: (i: number) => [string, T]) =>
            Object.fromEntries(Array.from({ length: count }, (_, i) => f(i)));
        const from: Json = { all: {}, ...entries((i) => [`o${i}`, { v: i + 0.5 }]) };
        const to: Json = { all: entries((i) => [`n${i}`, i + 0.5]), ...entries((i) => [`o${i}`, {}]) };
        const patch = diff(from, to);

        expect(patch).toHaveLength(count);
        expect(patch).toContainEqual({ op: "move", from: "/o3/v", path: "/all/n3" });
        expect(apply(from, patch)).toEqual(to);
    });

    test("does not move a value out of an array element or parent that changed later", () => {
        const flags = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, i]));
        const from: Json = { all: {}, list: { "0": { deep: { v: 0.5 } } }, parent: { v: 1.5 }, flags };
        const to: Json = { all: { a: 0.5, b: 1.5 }, list: { "0": {} }, parent: 7, flags: {} };
        const patch = diff(from, to);

        expect(patch.length).toBeGreaterThan(32);
        expect(apply(from, patch)).toEqual(to);
    });

    test("finds every rename after a list lost elements", () => {
        const keys = (prefix: string) =>
            Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${prefix}${i}`, i + 0.5]));
        const from: Json = { renamed: keys("old"), list: [1, 2, 3, 4, 5] };
        const to: Json = { renamed: keys("new"), list: [5] };
        const patch = diff(from, to);

        expect(patch.filter(({ op }) => op === "move")).toHaveLength(12);
        expect(patch).toHaveLength(16);
        expect(apply(from, patch)).toEqual(to);
    });

    test("skips a repeated value that an earlier array element lost", () => {
        const keys = (prefix: string) =>
            Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`${prefix}${i}`, true]));
        const from: Json = [{ lost: true, id: 1 }, keys("old")];
        const to: Json = [{ id: 1 }, keys("new")];
        const patch = diff(from, to);

        expect(patch[0]).toEqual({ op: "remove", path: "/0/lost" });
        expect(patch.slice(1).every((op) => op.op === "move" && op.from.startsWith("/1/old"))).toBe(true);
        expect(patch).toHaveLength(61);
        expect(apply(from, patch)).toEqual(to);
    });

    test("takes repeated values in order, also after some were moved", () => {
        const keys = (prefix: string, count: number) =>
            Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}${i}`, true]));
        const from: Json = { a: {}, b: { x: {}, ...keys("old", 60) } };
        const to: Json = { a: keys("moved", 20), b: { x: keys("inner", 20), ...keys("new", 20) } };
        const patch = diff(from, to);

        expect(patch.filter(({ op }) => op === "move")).toHaveLength(60);
        expect(apply(from, patch)).toEqual(to);
    });

    test.for([3000, 50_000])("round-trips %i levels, deeper than the call stack", (depth) => {
        const from = nest(depth, [0], ["old"], []);
        const to = nest(depth, [1], ["new"], [1]);

        expect(deepEquals(apply(from, diff(from, to)), to)).toBe(true);
    });
});

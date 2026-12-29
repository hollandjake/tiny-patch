import { describe, test } from "vitest";
import { apply } from "./apply";
import { diff } from "./diff";
import type { Json } from "./types";

describe("diff between an array and an object", () => {
    test.for([
        [[], {}],
        [{}, []],
        [[1, 2], { a: 1 }],
        [{ a: 1 }, [1]],
        // Same keys and values, only the container type differs
        [[1], { 0: 1 }],
        [{ 0: 1 }, [1]],
        [{ a: [] }, { a: {} }],
        [{ a: { x: 1 } }, { a: [1] }],
        [[[]], [{}]],
        [
            [{ 0: 1 }, 5],
            [5, [1]],
        ],
        // "length" exists on arrays, but it is not a member that a pointer can refer to
        [{ a: [1, 2] }, { a: { length: 2 }, b: 2 }],
        [{ a: { length: 2 } }, { a: [1, 2], b: 2 }],
        // A value inside the replaced container also appears elsewhere
        [{ a: [{ big: [1, 2, 3] }] }, { a: { 0: { big: [1, 2, 3] } }, b: { big: [1, 2, 3] } }],
        [{ a: { 0: { big: [1, 2, 3] } } }, { a: [{ big: [1, 2, 3] }], b: { big: [1, 2, 3] } }],
    ] as [Json, Json][])("%j -> %j round-trips", ([oldJson, newJson], { expect }) => {
        for (const transform of ["maximize", "minify"] as const) {
            const result = apply(oldJson, diff(oldJson, newJson, { transform } as { transform: "maximize" }));
            expect(result).toEqual(newJson);
            // toEqual alone does not always tell an array from an array-like object
            expect(JSON.stringify(result)).toBe(JSON.stringify(newJson));
        }
    });

    test("produces a single replace of the container", ({ expect }) => {
        expect(diff([1, 2], { a: 1 })).toEqual([{ op: "replace", path: "", value: { a: 1 } }]);
        expect(diff({ a: { x: 1 }, b: 1 }, { a: [1], b: 1 })).toEqual([{ op: "replace", path: "/a", value: [1] }]);
    });
});

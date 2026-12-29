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
        [[{}], [[]]],
        [{ a: {} }, { a: [] }],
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

describe("diff of containers inside arrays", () => {
    test.for([
        // An empty array inside an array is filled, not pushed aside by a new element
        [[[]], [[1]]],
        [
            [[], "b"],
            [[null], "b"],
        ],
        [{ a: [[], [1]] }, { a: [[2], [1]] }],
        // A changed element can't copy from a sibling that hasn't reached its final position yet
        [
            [{}, null, { x: "c" }],
            [{ x: null, y: "b" }, "b", null, "a"],
        ],
        [
            [{ y: 3, z: null, k: "a" }, null],
            [{ x: null }, 3, null, [null, 2]],
        ],
        // A removed value can't be moved later when its container was copied in the meantime
        [
            { a: [], b: [{ k: 1 }] },
            { a: [], b: [{}, {}], c: 1 },
        ],
    ] as [Json, Json][])("%j -> %j round-trips", ([oldJson, newJson], { expect }) => {
        expect(apply(oldJson, diff(oldJson, newJson))).toEqual(newJson);
    });
});

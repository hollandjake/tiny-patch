import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import type { Json } from "./types";

describe("moving an array element into something behind it", () => {
    test.for([
        [[null, 0, {}], "/0", "/1/a", [0, { a: null }]],
        [[1, 2, [3]], "/0", "/1/1", [2, [3, 1]]],
        [[{ a: 1 }, { b: { c: 2 } }, 3], "/2", "/1/b/d", [{ a: 1 }, { b: { c: 2, d: 3 } }]],
    ] as [Json, string, string, Json][])("%j: %s to %s", ([target, from, path, expected]) => {
        for (const preserveKeyOrder of [false, true]) {
            expect(apply(target, [{ op: "move", from, path }], { preserveKeyOrder })).toEqual(expected);
        }
    });
});

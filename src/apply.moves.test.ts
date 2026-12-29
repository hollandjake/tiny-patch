import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { MissingError } from "./error";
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

describe("moving a value into itself", () => {
    test.for([
        [[null, {}], "/0", "/0/a"],
        [[1, [2]], "/0", "/0/0"],
        [[1, { b: {} }], "/0", "/0/b/c"],
        [{ a: { b: 1 } }, "/a", "/a/c"],
        [{ a: 1 }, "/a", "/a/c"],
        [{ a: 1 }, "", "/a"],
    ] as [Json, string, string][])("%j: %s to %s is rejected", ([target, from, path]) => {
        for (const preserveKeyOrder of [false, true]) {
            const run = () => apply(target, [{ op: "move", from, path }], { preserveKeyOrder });
            expect(run).toThrow(MissingError);
        }
    });

    test.for([
        [[1, 2], "/0", "/0", [1, 2]],
        [{ a: 1 }, "/a", "/a", { a: 1 }],
        [{ a: 1, ab: {} }, "/a", "/ab/c", { ab: { c: 1 } }],
        [[1, 2, {}], "/1", "/0", [2, 1, {}]],
    ] as [Json, string, string, Json][])("%j: %s to %s is allowed", ([target, from, path, expected]) => {
        expect(apply(target, [{ op: "move", from, path }])).toEqual(expected);
    });
});

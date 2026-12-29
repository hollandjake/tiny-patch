import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { diff } from "./diff";
import { MissingError, PointerError } from "./error";
import type { Op } from "./patch";
import { decodePointer } from "./pointer";
import type { Json } from "./types";

describe("Invalid pointers", () => {
    test.for(["foo", "foo/bar", " /foo", "#/foo"])("%j must start with '/'", (path) => {
        expect(() => decodePointer(path)).toThrow(PointerError);
        for (const op of [
            ["+", path, 2],
            ["~", path, 2],
            ["-", path],
            ["?", path, 1],
            ["^", path, "/bar"],
            [">", path, "/bar"],
            ["^", "/foo", path],
            [">", "/foo", path],
        ] as Op[]) {
            expect(() => apply({ foo: 1 }, [op])).toThrow(PointerError);
        }
    });

    test("an empty pointer is the root", () => {
        expect(apply({ foo: 1 }, [["~", "", { bar: 2 }]])).toEqual({ bar: 2 });
    });
});

describe("Empty string keys", () => {
    test.for([
        [{ a: 1 }, { a: 1, "": 2 }],
        [{ "": 1, a: 1 }, { a: 1 }],
        [
            { "": 1, a: 1 },
            { "": 2, a: 1 },
        ],
        [{ x: { "": 1 } }, { x: { "": 2 } }],
        [{ "": { "": [1, 2] } }, { "": { "": [2, 1, 3] } }],
        [{ "": { a: 1 } }, { b: { a: 1 } }],
    ] as [Json, Json][])("%j -> %j round-trips", ([a, b]) => {
        expect(apply(a, diff(a, b))).toEqual(b);
    });

    test.for([
        [["+", "/", 2], { a: { "": 1 }, "": 2 }],
        [["-", "/a/"], { a: {} }],
        [["~", "/a/", 2], { a: { "": 2 } }],
        [["?", "/a/", 1], { a: { "": 1 } }],
        [["^", "/a/", "/b"], { a: { "": 1 }, b: 1 }],
        [[">", "/a/", "/b"], { a: {}, b: 1 }],
    ] as [Op, Json][])("%j uses the empty key", ([op, expected]) => {
        expect(apply({ a: { "": 1 } }, [op])).toEqual(expected);
    });

    test("a missing empty key is rejected", () => {
        expect(() => apply({ a: 1 }, [["~", "/", 2]])).toThrow(MissingError);
        expect(() => apply([1], [["~", "/", 2]])).toThrow(PointerError);
    });
});

describe("The key '-' of an object", () => {
    test.for([
        [["+", "/-", 2], { "-": 2, a: 0 }],
        [["-", "/-"], { a: 0 }],
        [["~", "/-", 2], { "-": 2, a: 0 }],
        [["?", "/-", 1], { "-": 1, a: 0 }],
        [["^", "/-", "/a"], { "-": 1, a: 1 }],
        [[">", "/a", "/-"], { "-": 0 }],
    ] as [Op, Json][])("%j", ([op, expected]) => {
        expect(apply({ "-": 1, a: 0 }, [op])).toEqual(expected);
    });

    test("replacing it when it is missing is rejected", () => {
        expect(() => apply({ a: 1 }, [["~", "/-", 2]])).toThrow(MissingError);
    });
});

describe("Array indices", () => {
    test.for(["-1", "-0", "01", "00", "1e0", "1.5", "0x1", " 1", "+1", "foo", "Infinity"])(
        "malformed index %j is rejected by every operation",
        (index) => {
            const path = `/${index}`;
            for (const op of [
                ["+", path, "x"],
                ["~", path, "x"],
                ["-", path],
                ["?", path, 2],
                ["^", path, "/0"],
                [">", path, "/0"],
                ["^", "/0", path],
                [">", "/0", path],
            ] as Op[]) {
                expect(() => apply([1, 2, 3], [op])).toThrow(PointerError);
            }
        },
    );

    test("a malformed index in the middle of a path is rejected", () => {
        expect(() => apply([{ a: 1 }, { a: 2 }], [["~", "/01/a", 3]])).toThrow(PointerError);
    });

    test.for([
        ["add", ["+", "/3", "x"]],
        ["replace", ["~", "/2", "x"]],
        ["replace with -", ["~", "/-", "x"]],
        ["remove", ["-", "/2"]],
        ["copy", ["^", "/0", "/3"]],
        ["move", [">", "/0", "/2"]],
    ] as [string, Op][])("out-of-bounds %s is rejected", ([, op]) => {
        expect(() => apply([1, 2], [op])).toThrow(MissingError);
    });

    test.for([
        ["add at the end", ["+", "/2", "x"], [1, 2, "x"]],
        ["add with -", ["+", "/-", "x"], [1, 2, "x"]],
        ["add at the start", ["+", "/0", "x"], ["x", 1, 2]],
        ["replace the last element", ["~", "/1", "x"], [1, "x"]],
        ["remove with -", ["-", "/-"], [1]],
        ["move to the end", [">", "/0", "/1"], [2, 1]],
        ["move with -", [">", "/0", "/-"], [2, 1]],
    ] as [string, Op, Json][])("%s still works", ([, op, expected]) => {
        expect(apply([1, 2], [op])).toEqual(expected);
    });

    test("index-like keys on objects are unaffected", () => {
        const patch: Op[] = [
            ["+", "/01", "a"],
            ["+", "/-1", "b"],
        ];
        expect(apply({}, patch)).toEqual({ "01": "a", "-1": "b" });
    });
});

describe("replace requires an existing target", () => {
    test("a missing object member is rejected", () => {
        expect(() => apply({ a: 1 }, [["~", "/b", 2]])).toThrow(MissingError);
        expect(() => apply({ a: {} }, [["~", "/a/b", 2]])).toThrow(MissingError);
    });

    test("falsy values can still be replaced", () => {
        for (const value of [null, 0, "", false]) {
            expect(apply({ a: value }, [["~", "/a", 1]])).toEqual({ a: 1 });
            expect(apply([value], [["~", "/0", 1]])).toEqual([1]);
        }
    });
});

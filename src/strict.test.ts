import { describe, test } from "vitest";
import { apply } from "./apply";
import { MissingError, PointerError } from "./error";
import type { Op } from "./patch";
import { decodePointer } from "./pointer";
import type { Json } from "./types";

describe("Invalid pointers", () => {
    test.for(["foo", "foo/bar", " /foo", "#/foo"])("%j must start with '/'", (path, { expect }) => {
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

    test.for(["", "/"])("%j is still the root", (path, { expect }) => {
        expect(apply({ foo: 1 }, [["~", path, { bar: 2 }]])).toEqual({ bar: 2 });
    });
});

describe("Array indices", () => {
    test.for(["-1", "-0", "01", "00", "1e0", "1.5", "0x1", " 1", "+1", "foo", "Infinity"])(
        "malformed index %j is rejected by every operation",
        (index, { expect }) => {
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

    test("a malformed index in the middle of a path is rejected", ({ expect }) => {
        expect(() => apply([{ a: 1 }, { a: 2 }], [["~", "/01/a", 3]])).toThrow(PointerError);
    });

    test.for([
        ["add", ["+", "/3", "x"]],
        ["replace", ["~", "/2", "x"]],
        ["replace with -", ["~", "/-", "x"]],
        ["remove", ["-", "/2"]],
        ["copy", ["^", "/0", "/3"]],
        // The value is removed first, which leaves a single element
        ["move", [">", "/0", "/2"]],
    ] as [string, Op][])("out-of-bounds %s is rejected", ([, op], { expect }) => {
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
    ] as [string, Op, Json][])("%s still works", ([, op, expected], { expect }) => {
        expect(apply([1, 2], [op])).toEqual(expected);
    });

    test("index-like keys on objects are unaffected", ({ expect }) => {
        const patch: Op[] = [
            ["+", "/01", "a"],
            ["+", "/-1", "b"],
        ];
        expect(apply({}, patch)).toEqual({ "01": "a", "-1": "b" });
    });
});

describe("replace requires an existing target", () => {
    test("a missing object member is rejected", ({ expect }) => {
        expect(() => apply({ a: 1 }, [["~", "/b", 2]])).toThrow(MissingError);
        expect(() => apply({ a: {} }, [["~", "/a/b", 2]])).toThrow(MissingError);
    });

    test("falsy values can still be replaced", ({ expect }) => {
        for (const value of [null, 0, "", false]) {
            expect(apply({ a: value }, [["~", "/a", 1]])).toEqual({ a: 1 });
            expect(apply([value], [["~", "/0", 1]])).toEqual([1]);
        }
    });
});

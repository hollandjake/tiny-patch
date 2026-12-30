import { describe, expect, test } from "bun:test";
import { MissingError, PointerError } from "./error";
import { decodePointer, decodeSegment, encodePointer, encodeSegment, evaluatePath } from "./pointer";
import type { Json } from "./types";

describe("decodePointer", () => {
    test.each([
        ["", []],
        ["/", [""]],
        ["/a/", ["a", ""]],
        ["//", ["", ""]],
        ["/a", ["a"]],
        ["/a/b", ["a", "b"]],
        ["/a/0", ["a", "0"]],
        ["/a//b", ["a", "", "b"]],
        ["/~0", ["~"]],
        ["/~1", ["/"]],
        ["/~01", ["~1"]],
        ["/~1~0", ["/~"]],
    ] as [ptr: string, tokens: string[]][])("decodes %j", (ptr, tokens) => {
        expect(decodePointer(ptr)).toEqual(tokens);
    });
});

describe("decodeSegment", () => {
    test.each([
        ["a", "a"],
        ["", ""],
        ["~0", "~"],
        ["~1", "/"],
        ["~01", "~1"],
        ["~1~0", "/~"],
        ["a~1b~0c", "a/b~c"],
        ["no escapes here", "no escapes here"],
    ] as [str: string, expected: string][])("decodes %j to %j", (str, expected) => {
        expect(decodeSegment(str)).toBe(expected);
    });

    test.each(["~", "~2", "a~b", "~~1", "~0~", "~1~a"])("rejects the escape in %j", (str) => {
        expect(() => decodeSegment(str)).toThrow(PointerError);
        expect(() => decodePointer(`/a/${str}/b`)).toThrow(PointerError);
    });
});

describe("encodePointer", () => {
    test.each([
        [[], ""],
        [["a"], "/a"],
        [["a", "b"], "/a/b"],
        [["a", "0"], "/a/0"],
        [["~"], "/~0"],
        [["/"], "/~1"],
        [["~1", "a/b"], "/~01/a~1b"],
        [[""], "/"],
        [["a", "", "b"], "/a//b"],
    ] as [tokens: string[], expected: string][])("encodes %j to %j", (tokens, expected) => {
        expect(encodePointer(tokens)).toBe(expected);
    });

    test("round-trips through decodePointer for arbitrary tokens", () => {
        for (const tokens of [["a"], ["a", "b"], ["~tilde", "/slash"], [], [""], ["a", "", "b"], ["", ""]]) {
            expect(decodePointer(encodePointer(tokens))).toEqual(tokens);
        }
    });
});

describe("encodeSegment", () => {
    test.each([
        ["a", "a"],
        ["", ""],
        ["~", "~0"],
        ["/", "~1"],
        ["/~", "~1~0"],
        ["~/", "~0~1"],
        ["no escapes here", "no escapes here"],
    ] as [str: string, expected: string][])("encodes %j to %j", (str, expected) => {
        expect(encodeSegment(str)).toBe(expected);
    });

    test("round-trips through decodeSegment for arbitrary keys", () => {
        for (const key of ["plain", "~tilde", "/slash", "~1/~0", ""]) {
            expect(decodeSegment(encodeSegment(key))).toBe(key);
        }
    });
});

describe("evaluatePath", () => {
    test("returns the root itself (as both parent and value) for an empty pointer", () => {
        const root = { a: 1 };
        expect(evaluatePath("", root)).toEqual([root, undefined, root]);
    });

    test("resolves a nested object path", () => {
        const root = { a: { b: { c: 42 } } };
        expect(evaluatePath("/a/b/c", root)).toEqual([root.a.b, "c", 42]);
    });

    test("resolves an array index (key stays the original string token, unlike '-' which resolves to a number)", () => {
        const root = { a: [10, 20, 30] };
        expect(evaluatePath("/a/1", root)).toEqual([root.a, "1", 20]);
    });

    describe("'-' array member", () => {
        test("resolves to the length (one past the last element) when existCheck is not set", () => {
            const root = { a: [10, 20, 30] };
            expect(evaluatePath("/a/-", root)).toEqual<unknown>([root.a, "3", undefined]);
        });

        test("is missing when existCheck is set, also in the middle of a path", () => {
            const root = { a: [10, 20, { b: 1 }] };
            expect(() => evaluatePath("/a/-", root, true)).toThrow(MissingError);
            expect(() => evaluatePath("/a/-/b", root, true)).toThrow(MissingError);
            expect(() => evaluatePath("/a/-/b", root)).toThrow(MissingError);
        });

        test("is an ordinary key of an object", () => {
            const root = { a: { "-": 1 } };
            expect(evaluatePath("/a/-", root, true)).toEqual([root.a, "-", 1]);
            expect(() => evaluatePath("/-", root, true)).toThrow(MissingError);
        });

        test("throws PointerError when used on a primitive", () => {
            expect(() => evaluatePath("/a/-", { a: 1 })).toThrow(PointerError);
        });
    });

    describe("missing paths", () => {
        test("returns undefined for a missing object key when existCheck is not set", () => {
            const root = { a: 1 };
            expect(evaluatePath("/missing", root)).toEqual<unknown>([root, "missing", undefined]);
        });

        test("throws MissingError for a missing object key when existCheck is set", () => {
            const root = { a: 1 };
            expect(() => evaluatePath("/missing", root, true)).toThrow(MissingError);
        });

        test("throws MissingError when an intermediate parent is undefined/null, regardless of existCheck", () => {
            const root = { a: null };
            expect(() => evaluatePath("/a/b", root)).toThrow(MissingError);
            expect(() => evaluatePath("/a/b", root, true)).toThrow(MissingError);
        });

        test("throws MissingError for an out-of-bounds array index when existCheck is set", () => {
            const root = { a: [1, 2] };
            expect(() => evaluatePath("/a/5", root, true)).toThrow(MissingError);
        });

        test("does not throw for an out-of-bounds array index when existCheck is not set", () => {
            const root = { a: [1, 2] };
            expect(evaluatePath("/a/5", root)).toEqual<unknown>([root.a, "5", undefined]);
        });

        test("throws MissingError when existCheck is set and the resolved value is undefined", () => {
            const root = { a: undefined } as unknown as Json;
            expect(() => evaluatePath("/a", root, true)).toThrow(MissingError);
        });
    });

    describe("invalid keys", () => {
        test("throws PointerError when traversing into a primitive", () => {
            const root = { a: 1 };
            expect(() => evaluatePath("/a/b", root)).toThrow(PointerError);
        });

        test("throws PointerError for a non-numeric array key", () => {
            const root = { a: [1, 2, 3] };
            expect(() => evaluatePath("/a/foo", root)).toThrow(PointerError);
        });
    });

    test("hasOwn (not `in`) governs existence, so inherited properties are treated as missing", () => {
        const root = { a: Object.create({ inherited: 1 }) };
        expect(() => evaluatePath("/a/inherited", root, true)).toThrow(MissingError);
    });
});

describe("runtimes without String.prototype.replaceAll", () => {
    const { replaceAll } = String.prototype;

    test("escape and unescape keys", () => {
        try {
            Reflect.deleteProperty(String.prototype, "replaceAll");
            expect(encodeSegment("a/b~c/d~")).toBe("a~1b~0c~1d~0");
            expect(decodeSegment("a~1b~0c~1d~0~01")).toBe("a/b~c/d~~1");
        } finally {
            Object.defineProperty(String.prototype, "replaceAll", {
                value: replaceAll,
                writable: true,
                configurable: true,
            });
        }
    });
});

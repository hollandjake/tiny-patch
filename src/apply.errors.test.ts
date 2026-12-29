import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { InvalidOperationError, InvalidPatchError, PointerError, TestError } from "./error";
import type { Patch } from "./patch";
import type { Json } from "./types";

const withoutText: Json = { toString: null };
const circular: Record<string, unknown> = { op: "unknown" };
circular.self = circular;
const deep = JSON.parse("[".repeat(50_000) + "]".repeat(50_000)) as Json;

describe("errors about values that cannot be turned into text", () => {
    test.for([
        ["a patch", null, withoutText, InvalidPatchError, "Invalid patch: '[object Object]'"],
        ["a patch without a prototype", null, Object.create(null), InvalidPatchError, "'[object Object]'"],
        ["a symbol as a patch", null, Symbol("s"), InvalidPatchError, "Invalid patch: 'Symbol(s)'"],
        ["a circular operation", null, [circular], InvalidOperationError, "Invalid operation: '[object Object]'"],
        ["a bigint in an operation", null, [{ op: "x", value: 1n }], InvalidOperationError, "'[object Object]'"],
        [
            "the tested value",
            [withoutText],
            [{ op: "test", path: "", value: null }],
            TestError,
            "'[object Array]' !== 'null'",
        ],
        [
            "the expected value",
            1,
            [{ op: "test", path: "", value: withoutText }],
            TestError,
            "'1' !== '[object Object]'",
        ],
        ["an array with a wrong index", [withoutText], [{ op: "remove", path: "/x" }], PointerError, "[object Array]"],
        ["a very deep array", deep, [{ op: "remove", path: "/x" }], PointerError, "Invalid key 'x' for"],
    ] as [string, Json, Patch, new (...args: never[]) => Error, string][])("%s", ([, target, patch, type, message]) => {
        const run = () => apply(target, patch);

        expect(run).toThrow(type);
        expect(run).toThrow(message);
    });

    test("ordinary values are still shown", () => {
        expect(() => apply([1, 2], [{ op: "remove", path: "/x" }])).toThrow("Invalid key 'x' for 1,2");
        expect(() => apply(1, [{ op: "test", path: "", value: "a" }])).toThrow("Test failed: '1' !== 'a'");
        expect(() => apply(1, [{ op: "x" }] as never)).toThrow(`Invalid operation: '{"op":"x"}'`);
    });
});

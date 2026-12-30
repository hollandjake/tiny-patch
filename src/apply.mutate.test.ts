import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { deepFreeze } from "./deepFreeze";
import { MissingError, PointerError, TestError } from "./error";
import type { Maxi, Op, Patch } from "./patch";
import type { Json } from "./types";

const LENGTH = 5000;
const numbers = () => Array.from({ length: LENGTH }, (_, i) => i);
const churn = (parent: string): Maxi.Op[] =>
    Array.from({ length: 100 }, (_, i) =>
        i % 2 === 0 ? { op: "add", path: `${parent}/0`, value: "new" } : { op: "remove", path: `${parent}/0` },
    );

describe("mutate", () => {
    test.for([
        ["no operations", { a: 1 }, [], { a: 1 }],
        ["add", { a: { b: 1 } }, [["+", "/a/c", 2]], { a: { b: 1, c: 2 } }],
        ["remove", { a: [1, 2] }, [["-", "/a/0"]], { a: [2] }],
        ["replace", [1, 2], [["~", "/0", 3]], [3, 2]],
        ["move", { a: 1, b: {} }, [[">", "/a", "/b/c"]], { b: { c: 1 } }],
        ["move into an array", { a: 1, b: [2] }, [[">", "/a", "/b/0"]], { b: [1, 2] }],
        ["copy", { a: [1] }, [["^", "/a", "/b"]], { a: [1], b: [1] }],
        [
            "test and add",
            { a: 1 },
            [
                ["?", "/a", 1],
                ["+", "/b", 2],
            ],
            { a: 1, b: 2 },
        ],
    ] as [string, Json, Patch, Json][])("%s changes the target", ([, target, patch, expected]) => {
        const result = apply(target, patch, { mutate: true });
        expect(result).toBe(target);
        expect(target).toEqual(expected);
    });

    test("untouched values are not copied", () => {
        const kept = { deep: [1] };
        const result = apply({ kept }, [["+", "/a", 1]], { mutate: true }) as { kept: Json };
        expect(result.kept).toBe(kept);
    });

    test.for([undefined, false])("mutate: %s leaves the target alone", (mutate) => {
        const target = deepFreeze({ a: [1] });
        expect(apply(target, [["+", "/a/0", 0]], { mutate })).toEqual({ a: [0, 1] });
    });

    test("a patch can be applied again: its values are not shared", () => {
        const patch: Patch = [
            ["+", "/a", { list: [] }],
            ["+", "/a/list/-", 1],
        ];
        const target: Json = {};
        apply(target, patch, { mutate: true });
        apply(target, patch, { mutate: true });
        expect(target).toEqual({ a: { list: [1] } });
        expect(patch[0]).toEqual(["+", "/a", { list: [] }]);
    });

    test("copied values are independent", () => {
        const target = { a: [1] };
        apply(
            target,
            [
                ["^", "/a", "/b"],
                ["+", "/b/-", 2],
            ],
            { mutate: true },
        );
        expect(target).toEqual({ a: [1], b: [1, 2] } as never);
    });

    test("operations on the root return the new root", () => {
        const target = { a: { b: 1 } };
        expect(apply(target, [["~", "", [1]]], { mutate: true })).toEqual([1]);
        expect(apply(target, [["-", ""]], { mutate: true })).toBeUndefined();
        expect(target).toEqual({ a: { b: 1 } });
        expect(apply(target, [[">", "/a", ""]], { mutate: true })).toEqual({ b: 1 });
    });

    test("preserveKeyOrder renames keys in the same object", () => {
        const nested = { x: 1, y: 2, z: 3 };
        const target = { a: nested, b: 2, c: 3 };
        const patch: Patch = [
            [">", "/a/x", "/a/w"],
            [">", "/a", "/first"],
            [">", "/b", "/second"],
        ];
        const result = apply(target, patch, { mutate: true, preserveKeyOrder: true });
        expect(result).toBe(target);
        expect((result as unknown as { first: Json }).first).toBe(nested);
        expect(JSON.stringify(target)).toBe('{"first":{"w":1,"y":2,"z":3},"second":2,"c":3}');
    });

    test("preserveKeyOrder keeps an own __proto__ key as plain data", () => {
        const target = JSON.parse('{"a":1,"__proto__":{"polluted":1}}');
        apply(target, [[">", "/a", "/b"]], { mutate: true, preserveKeyOrder: true });
        expect(Object.getPrototypeOf(target)).toBe(Object.prototype);
        expect(JSON.stringify(target)).toBe('{"b":1,"__proto__":{"polluted":1}}');
    });

    test("many separated renames keep the object and the order of its keys", () => {
        const count = 1000;
        const target: Json = Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, i]));
        const patch = Object.keys(target).flatMap((key, i): Op[] => [
            [">", `/${key}`, `/n${i}`],
            ["?", `/n${i}`, i],
        ]);
        expect(apply(target, patch, { mutate: true, preserveKeyOrder: true })).toBe(target);
        expect(Object.keys(target)).toEqual(Array.from({ length: count }, (_, i) => `n${i}`));
    });
});

describe("mutate with an operation that fails", () => {
    test.for([
        ["a missing parent", { a: 1, b: 2 }, "/a", "/x/y", MissingError],
        ["an index past the end", { a: 1, b: [] }, "/a", "/b/1", MissingError],
        ["an invalid index", { a: 1, b: [] }, "/a", "/b/x", PointerError],
        ["a missing parent, from an array", [1, 2, {}], "/0", "/1/x/y", MissingError],
        ["an index past the end, from an array", [1, 2, 3], "/0", "/3", MissingError],
    ] as [string, Json, string, string, new (...args: never[]) => Error][])(
        "a move to %s does not lose the value",
        ([, target, from, path, error]) => {
            for (const preserveKeyOrder of [false, true]) {
                const before = JSON.stringify(target);
                expect(() => apply(target, [[">", from, path]], { mutate: true, preserveKeyOrder })).toThrow(error);
                expect(JSON.stringify(target)).toBe(before);
            }
        },
    );

    test.for([
        [["-", "/list/x"], PointerError],
        [["-", `/list/${LENGTH + 1}`], MissingError],
        [["-", "/missing"], MissingError],
        [["?", "/list", []], TestError],
        [["?", "/other", 2], TestError],
        [[">", "/list/0", "/list/x"], PointerError],
        [[">", "/list/0", "/missing/x"], MissingError],
        [[">", "/other", "/list/x"], PointerError],
    ] as [Op, new (...args: never[]) => Error][])("%j keeps a long array with its changes", ([op, error]) => {
        const target = { list: numbers() as Json[], other: 1 };
        const list = target.list;
        const patch: Patch = [...churn("/list"), ["+", "/list/0", "first"], op];
        expect(() => apply(target, patch, { mutate: true })).toThrow(error);
        expect(target).toEqual({ list: ["first", ...numbers()], other: 1 });
        expect(target.list).toBe(list);
    });
});

test("a readonly list cannot be mutated", () => {
    const target = deepFreeze([1]);
    // @ts-expect-error
    expect(() => apply(target, [["+", "/0", 0]], { mutate: true })).toThrow(TypeError);
    expect(target).toEqual([1]);
});

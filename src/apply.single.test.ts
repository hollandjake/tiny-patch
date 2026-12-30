import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { InvalidOperationError, InvalidPatchError, MissingError, TestError } from "./error";
import { type Op, type Patch } from "./patch";
import type { Json } from "./types";

const document = () => ({ a: { b: [1, 2] }, c: "x" }) as Json;

const OPS: [op: Op, expected: Json | undefined][] = [
    [
        { op: "add", path: "/d", value: [3] },
        { a: { b: [1, 2] }, c: "x", d: [3] },
    ],
    [{ op: "add", path: "", value: [3] }, [3]],
    [{ op: "remove", path: "/c" }, { a: { b: [1, 2] } }],
    [{ op: "remove", path: "" }, undefined],
    [
        { op: "replace", path: "/c", value: [3] },
        { a: { b: [1, 2] }, c: [3] },
    ],
    [{ op: "replace", path: "", value: [3] }, [3]],
    [
        { op: "move", from: "/a/b/0", path: "/d" },
        { a: { b: [2] }, c: "x", d: 1 },
    ],
    [{ op: "move", from: "/a", path: "" }, { b: [1, 2] }],
    [
        { op: "copy", from: "/a/b", path: "/d" },
        { a: { b: [1, 2] }, c: "x", d: [1, 2] },
    ],
    [
        { op: "test", path: "/a", value: { b: [1, 2] } },
        { a: { b: [1, 2] }, c: "x" },
    ],
    [["~", "/c", 1], { a: { b: [1, 2] }, c: 1 }],
    [["?", "/c", "x"], { a: { b: [1, 2] }, c: "x" }],
];

describe("a patch of one operation", () => {
    test.each(OPS)("%j keeps the target and the patch as they were", (op, expected) => {
        const target = document();
        const patch: Patch = [op];
        const before = JSON.stringify(patch);
        const result = apply(target, patch);

        expect(result).toEqual(expected as any);
        expect(target).toEqual(document());
        expect(JSON.stringify(patch)).toBe(before);
        expect(result).not.toBe(target);
        if (typeof result === "object" && result !== null && "a" in result) {
            expect(result.a).not.toBe((target as any).a);
        }
    });

    test.each(OPS)("%j gives the same result with mutate and in a longer patch", (op, expected) => {
        expect(apply(document(), [op], { mutate: true })).toEqual(expected as any);
        const longer: Patch = [{ op: "test", path: "/c", value: "x" }, op];
        expect(apply(document(), longer)).toEqual(expected as any);
    });

    test("a test operation returns the target itself with mutate", () => {
        const target = document();
        expect(apply(target, [{ op: "test", path: "/c", value: "x" }], { mutate: true })).toBe(target);
    });

    test("copies the value unless reusePatchValues is set", () => {
        const value = [3];
        const patch: Patch = [{ op: "add", path: "/d", value }];
        expect((apply(document(), patch) as any).d).not.toBe(value);
        expect((apply(document(), patch, { reusePatchValues: true }) as any).d).toBe(value);
    });

    test("preserveKeyOrder still applies", () => {
        const result = apply(document(), [{ op: "move", from: "/a", path: "/z" }], { preserveKeyOrder: true });
        expect(Object.keys(result as any)).toEqual(["z", "c"]);
    });

    test("fails with the same errors", () => {
        expect(() => apply(document(), [{ op: "test", path: "/c", value: 1 }])).toThrow(TestError);
        expect(() => apply(document(), [{ op: "remove", path: "/q" }])).toThrow(MissingError);
        for (const op of [null, undefined, 1, {}, [], { op: "add", path: "/d" }, { op: "x", path: "" }, ["+", "/d"]]) {
            expect(() => apply(document(), [op] as any)).toThrow(InvalidOperationError);
        }
        for (const patch of [null, undefined, "x", { length: 1, 0: { op: "remove", path: "/c" } }]) {
            expect(() => apply(document(), patch as any)).toThrow(InvalidPatchError);
        }
    });
});

test("an invalid operation or a hole is rejected before anything is applied", () => {
    const remove = { op: "remove", path: "/c" };
    const hole: unknown[] = [remove];
    hole.length = 3;
    for (const patch of [[remove, null], [remove, remove, { op: "add", path: "/d" }], hole, new Array(1)]) {
        const target = document();
        expect(() => apply(target, patch as any, { mutate: true })).toThrow(InvalidOperationError);
        expect(target).toEqual(document());
    }
});

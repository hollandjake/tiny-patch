import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { TestError } from "./error";
import type { Maxi } from "./patch";
import type { Json, JsonObject } from "./types";

const COUNT = 400;
const OPTIONS = { preserveKeyOrder: true };

const numbered = (prefix: string, count = COUNT): JsonObject =>
    Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}${i}`, i]));
const rename = (from: string, path: string): Maxi.Op => ({ op: "move", from, path });
const renameAll = (parent: string, between: (i: number) => Maxi.Op[]): Maxi.Op[] =>
    Array.from({ length: COUNT }, (_, i) => [rename(`${parent}/a${i}`, `${parent}/b${i}`), ...between(i)]).flat();
const keysOf = (value: Json | undefined) => Object.keys(value as JsonObject);

describe("apply with preserveKeyOrder, when other operations separate many renames", () => {
    const renamed = Object.keys(numbered("b"));

    test("keeps the order with a test after each rename", () => {
        const patch = renameAll("", (i) => [{ op: "test", path: `/b${i}`, value: i }]);
        const result = apply(numbered("a"), patch, OPTIONS);

        expect(result).toEqual(numbered("b"));
        expect(keysOf(result)).toEqual(renamed);
    });

    test("puts keys at the end when they are added, or removed and added again", () => {
        const patch = renameAll("", (i) => [
            { op: "add", path: `/new${i}`, value: i },
            { op: "remove", path: `/b${i}` },
            { op: "add", path: `/b${i}`, value: i },
        ]);
        const result = apply({ ...numbered("a"), kept: true }, patch, OPTIONS);

        expect(keysOf(result)).toEqual(["kept", ...renamed.flatMap((key, i) => [`new${i}`, key])]);
    });

    test("keeps the place of a key that is overwritten or renamed to itself", () => {
        const patch = renameAll("", (i) => [
            { op: "add", path: `/b${i}`, value: "new" },
            rename(`/b${i}`, `/b${i}`),
            { op: "replace", path: `/b${i}`, value: i },
        ]);

        expect(keysOf(apply(numbered("a"), patch, OPTIONS))).toEqual(renamed);
    });

    test("puts a renamed number-like key before the other keys", () => {
        const patch = [
            ...renameAll("", () => [{ op: "test", path: "/7", value: "seven" }]),
            rename("/7", "/seven"),
            rename("/3", "/4"),
            rename("/b0", "/5"),
            rename("/5", "/last"),
        ];
        const result = apply({ ...numbered("a"), 3: "three", 7: "seven" }, patch, OPTIONS);

        expect(keysOf(result)).toEqual(["4", "last", "seven", ...renamed.slice(1)]);
    });

    test("copies and moves an object with its keys in order", () => {
        const patch = [
            ...renameAll("/x", (i) => [{ op: "test", path: `/x/b${i}`, value: i }]),
            { op: "copy", from: "", path: "/copy" },
            rename("/x/b0", "/x/again"),
            { op: "move", from: "/x", path: "/list/0" },
        ] satisfies Maxi.Op[];
        const result = apply({ x: numbered("a"), list: [] }, patch, OPTIONS) as {
            copy: { x: Json };
            list: [Json];
        };

        expect(keysOf(result.copy.x)).toEqual(renamed);
        expect(keysOf(result.list[0])).toEqual(["again", ...renamed.slice(1)]);
    });

    test("reports a failed test with the keys in order", () => {
        const patch = [
            ...renameAll("", (i) => [{ op: "test", path: `/b${i}`, value: i }]),
            { op: "test", path: "", value: null },
        ] satisfies Maxi.Op[];

        let error: unknown;
        try {
            apply(numbered("a"), patch, OPTIONS);
        } catch (e) {
            error = e;
        }
        expect(error).toBeInstanceOf(TestError);
        expect(keysOf((error as TestError).actual as Json)).toEqual(renamed);
    });

    test("does not change the target", () => {
        const target = numbered("a");
        apply(
            target,
            renameAll("", () => [{ op: "test", path: "", value: null }]).filter(({ op }) => op === "move"),
            OPTIONS,
        );

        expect(keysOf(target)).toEqual(Object.keys(numbered("a")));
    });
});

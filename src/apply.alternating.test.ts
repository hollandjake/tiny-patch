import { describe, expect, test } from "bun:test";
import { apply, type ApplyOptions } from "./apply";
import type { Maxi } from "./patch";
import type { Json, JsonObject } from "./types";

const COUNT = 100;
const create = (): JsonObject =>
    Object.fromEntries([["first", 0], ...Array.from({ length: COUNT }, (_, i) => [`old${i}`, { i }]), ["last", 1]]);
const each = (ops: (i: number) => Maxi.Op[]): Maxi.Op[] => Array.from({ length: COUNT }, (_, i) => ops(i)).flat();
const replaceAll = each((i) => [
    { op: "remove", path: `/old${i}` },
    { op: "add", path: `/new${i}`, value: i },
]);
const replaced = Array.from({ length: COUNT }, (_, i): [string, Json] => [`new${i}`, i]);

describe.each<[string, ApplyOptions]>([
    ["a copy", {}],
    ["the document itself", { mutate: true }],
    ["a copy, preserving key order", { preserveKeyOrder: true }],
    ["the document itself, preserving key order", { preserveKeyOrder: true, mutate: true }],
])("a long patch that removes and adds keys in turn, on %s", (_, options) => {
    const entriesAfter = (patch: Maxi.Op[]) => Object.entries(apply(create(), patch, options) as JsonObject);

    test("leaves no trace of the removed keys", () => {
        expect(entriesAfter(replaceAll)).toEqual([["first", 0], ["last", 1], ...replaced]);
    });

    test("adds a removed key again at the end", () => {
        const entries = entriesAfter([...replaceAll, { op: "add", path: "/old99", value: "again" }]);
        expect(entries).toEqual([["first", 0], ["last", 1], ...replaced, ["old99", "again"]]);
    });

    test("does not find a removed key", () => {
        const target = create();
        const patch: Maxi.Op[] = [...replaceAll, { op: "replace", path: "/old99", value: 1 }];
        expect(() => apply(target, patch, options)).toThrow("Value required at path: 'old99'");
        if (options.mutate) expect(Object.keys(target)).toEqual(["first", "last", ...replaced.map(([key]) => key)]);
    });

    test("compares, copies and renames without the removed keys", () => {
        const expected = { first: 0, last: 1, ...Object.fromEntries(replaced) };
        const result = apply(
            { list: create() },
            [
                ...replaceAll.map((op): Maxi.Op => ({ ...op, path: `/list${op.path}` })),
                { op: "test", path: "/list", value: expected },
                ...replaceAll.map(({ path }): Maxi.Op => ({ op: "add", path: `/list${path}`, value: 0 })),
                ...each((i) => [{ op: "remove", path: `/list/old${i}` }]),
                { op: "copy", from: "/list", path: "/copy" },
                ...each((i) => [{ op: "remove", path: `/list/new${i}` }]),
                { op: "move", from: "/list/first", path: "/list/renamed" },
            ],
            options,
        ) as { list: JsonObject; copy: JsonObject };
        expect(Object.keys(result.copy).sort()).toEqual(Object.keys(expected).sort());
        expect(Object.keys(result.list)).toEqual(options.preserveKeyOrder ? ["renamed", "last"] : ["last", "renamed"]);
    });
});

import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { MissingError, PointerError, TestError } from "./error";
import type { Maxi } from "./patch";
import type { Json } from "./types";

const LENGTH = 5000;
const numbers = (length = LENGTH): number[] => Array.from({ length }, (_, i) => i);
const repeat = (count: number, ops: (i: number) => Maxi.Op[]): Maxi.Op[] =>
    Array.from({ length: count }, (_, i) => ops(i)).flat();
const addAndRemove = (parent: string, count = 50): Maxi.Op[] =>
    repeat(count, () => [
        { op: "add", path: `${parent}/0`, value: "new" },
        { op: "remove", path: `${parent}/0` },
    ]);

describe("apply with many scattered changes in a long array", () => {
    test("moves, adds, replaces and removes like a plain array", () => {
        const expected: Json[] = numbers();
        const patch = repeat(2000, (i) => {
            const from = (i * 7919) % LENGTH;
            const to = (i * 104729) % LENGTH;
            expected.splice(to, 0, ...expected.splice(from, 1));
            expected[from] = `edited ${i}`;
            expected.splice(to, 0, i);
            expected.splice(from, 1);
            return [
                { op: "move", from: `/${from}`, path: `/${to}` },
                { op: "replace", path: `/${from}`, value: `edited ${i}` },
                { op: "add", path: `/${to}`, value: i },
                { op: "remove", path: `/${from}` },
            ];
        });

        expect(apply(numbers(), patch)).toEqual(expected);
    });

    test("grows and shrinks at one place", () => {
        const count = 6000;
        const patch = [
            ...repeat(count, (i) => [{ op: "add", path: "/10", value: -i }]),
            ...repeat(LENGTH + count, () => [{ op: "remove", path: "/0" }]),
            { op: "add", path: "/-", value: "last" },
            { op: "add", path: "/0", value: "first" },
        ] satisfies Maxi.Op[];

        expect(apply(numbers(), patch)).toEqual(["first", "last"]);
    });

    test("copies, compares and moves the array with its changes", () => {
        const changed = ["new", ...numbers()];
        const patch = [
            ...addAndRemove("/list"),
            { op: "add", path: "/list/0", value: "new" },
            { op: "test", path: "/list", value: changed },
            ...addAndRemove("/list"),
            { op: "copy", from: "", path: "/copy" },
            ...addAndRemove("/list"),
            { op: "move", from: "/list", path: "/moved" },
            { op: "test", path: `/moved/${LENGTH}`, value: LENGTH - 1 },
            { op: "remove", path: "/moved/0" },
        ] satisfies Maxi.Op[];

        expect(apply({ list: numbers() }, patch)).toEqual({ moved: numbers(), copy: { list: changed } });
    });

    test("changes objects inside the array, also when their keys keep their order", () => {
        const rows = numbers().map((id) => ({ id, name: "x" }));
        const patch = [
            ...addAndRemove(""),
            { op: "move", from: "/7/id", path: "/7/key" },
            { op: "replace", path: "/8/name", value: "y" },
        ] satisfies Maxi.Op[];
        const result = apply(rows, patch, { preserveKeyOrder: true }) as Json[];

        expect(JSON.stringify(result.slice(7, 9))).toBe('[{"key":7,"name":"x"},{"id":8,"name":"y"}]');
    });

    test("fails like a plain array", () => {
        const changed = [...addAndRemove("/list"), { op: "add", path: "/list/0", value: "new" }] satisfies Maxi.Op[];
        const run = (op: Maxi.Op) => () => apply({ list: numbers() }, [...changed, op]);

        expect(run({ op: "remove", path: `/list/${LENGTH + 1}` })).toThrow(MissingError);
        expect(run({ op: "add", path: `/list/${LENGTH + 2}`, value: 1 })).toThrow(MissingError);
        expect(run({ op: "test", path: "/list", value: [] })).toThrow(TestError);
        expect(run({ op: "remove", path: "/list/x" })).toThrow(PointerError);
        expect(run({ op: "remove", path: "/list/x" })).toThrow(`Invalid key 'x' for new,0,1,2,`);
    });

    test("does not change the target", () => {
        const target = numbers();
        apply(target, [...addAndRemove(""), { op: "remove", path: "/0" }]);

        expect(target).toEqual(numbers());
    });
});

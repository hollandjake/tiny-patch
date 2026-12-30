import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import type { Op, Patch } from "./patch";
import type { Json } from "./types";

const LENGTH = 5000;
const value = () => ({ list: [1] });
const manyKeys = (): Json => Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, i]));
const renames = Array.from({ length: 40 }, (_, i): Op => [">", `/k${i}`, `/n${i}`]);

describe.each([false, true])("reusePatchValues, mutate: %s", (mutate) => {
    const added = value();
    const cases: [string, Json, Patch, (result: any) => unknown][] = [
        ["add to an object", {}, [["+", "/a", added]], (result) => result.a],
        ["add to an array", [0], [["+", "/0", added]], (result) => result[0]],
        ["add as the root", {}, [["+", "", added]], (result) => result],
        ["replace", { a: 1 }, [["~", "/a", added]], (result) => result.a],
        ["replace the root", {}, [["~", "", added]], (result) => result],
        ["add between renames", manyKeys(), [...renames, ["+", "/added", added]], (result) => result.added],
        [
            "add in a run on a long array",
            Array.from({ length: LENGTH }, (_, i) => i),
            Array.from({ length: 40 }, (_, i): Op => ["+", `/${i}`, i === 20 ? added : i]),
            (result) => result[20],
        ],
    ];

    test.each(cases)("%s uses the value itself", (_, target, patch, read) => {
        expect(read(apply(structuredClone(target), patch, { mutate, reusePatchValues: true }))).toBe(added);
    });

    test.each(cases)("%s copies the value by default", (_, target, patch, read) => {
        const result = read(apply(structuredClone(target), patch, { mutate }));
        expect(result).toEqual(added);
        expect(result).not.toBe(added);
    });

    test("the copy operation still copies", () => {
        const patch: Patch = [
            ["+", "/a", value()],
            ["^", "/a", "/b"],
            ["+", "/b/list/-", 2],
        ];
        expect(apply({}, patch, { mutate, reusePatchValues: true })).toEqual({ a: { list: [1] }, b: { list: [1, 2] } });
    });
});

test("reusePatchValues does not change the target without mutate", () => {
    const target = { a: [1] };
    apply(target, [["+", "/a/-", value()]], { reusePatchValues: true });
    expect(target).toEqual({ a: [1] });
});

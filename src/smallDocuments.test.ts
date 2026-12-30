import { describe, expect, test } from "bun:test";
import { isDeepStrictEqual } from "node:util";
import { applyPatch } from "rfc6902";
import { apply } from "./apply";
import { deepFreeze } from "./deepFreeze";
import { diff, type DiffOptions } from "./diff";
import { hash, type HashFn } from "./hash";
import type { Json } from "./types";

const listsOf = (values: Json[], maxLength: number): Json[][] => {
    const lists: Json[][] = [[]];
    for (let i = 0; i < lists.length; i++) {
        if (lists[i].length < maxLength) for (const value of values) lists.push([...lists[i], value]);
    }
    return lists;
};

const objectsOf = (keys: string[], values: Json[]): Json[] =>
    keys.reduce<{ [key: string]: Json }[]>(
        (objects, key) =>
            objects.flatMap((object) => [object, ...values.map((value) => ({ ...object, [key]: value }))]),
        [{}],
    );

const nested: Json[] = [0, 1, [0], [1], [0, 1], { a: 0 }, { a: 1 }, { a: 0, b: 1 }];

const rows: Json[] = [0, {}, { a: 0 }, { a: 1 }, { a: 0, b: 1 }];

const DOCUMENTS: [name: string, documents: Json[], hash: HashFn][] = [
    ["lists of up to 5 items", listsOf([0, 1, 2, 3], 5), hash],
    ["objects of up to 3 keys", objectsOf(["a", "b", "0"], [0, 1, [0], { a: 0 }, [0, 1], { a: 1 }]), hash],
    [
        "nested lists and objects",
        [...listsOf(nested, 2), ...objectsOf(["a", "b"], nested), ...objectsOf(["a", "b"], listsOf([0, 1], 2))],
        hash,
    ],
    ["lists of objects", listsOf(rows, 3), hash],
    [
        "a list next to a value",
        listsOf(rows, 3).flatMap((list): Json[] => [{ list }, { list, a: 0 }, { a: 0, list }, { list, a: { a: 0 } }]),
        hash,
    ],
    ["lists where every hash is the same", listsOf([0, 1, 2], 4), () => 0],
    ["lists of objects where every hash is the same", listsOf(rows, 3), () => 0],
];

const createsWithBoth = (from: Json, to: Json, options: DiffOptions): boolean => {
    const patch = diff(from, to, options);
    if (!isDeepStrictEqual(apply(from, patch), to)) return false;
    if (patch.some(({ path }) => path === "")) return true;
    const reference = JSON.parse(JSON.stringify(from));
    return applyPatch(reference, patch).every((error) => error === null) && isDeepStrictEqual(reference, to);
};

describe("diff of every pair of small documents gives a patch that creates the second", () => {
    test.each(DOCUMENTS)(
        "%s",
        (_, shared, hashFn) => {
            const documents: Json[] = JSON.parse(JSON.stringify(shared));
            documents.forEach((document) => deepFreeze(document));

            const failures: string[] = [];
            for (const from of documents) {
                for (const to of documents) {
                    if (!createsWithBoth(from, to, { hash: hashFn })) failures.push(JSON.stringify([from, to]));
                }
            }
            expect(failures).toEqual([]);
        },
        60_000,
    );
});

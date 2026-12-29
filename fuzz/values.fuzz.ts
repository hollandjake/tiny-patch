import { expect } from "bun:test";
import { isDeepStrictEqual } from "node:util";
import * as fc from "fast-check";
import { apply, decodePointer, deepClone, deepEquals, diff, encodePointer, hash, type Json } from "../src";
import { fuzz, json } from "./setup";

const reverseKeys = (value: Json): Json => {
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(reverseKeys);
    return Object.fromEntries(
        Object.entries(value)
            .reverse()
            .map(([key, member]) => [key, reverseKeys(member)]),
    );
};

fuzz(
    "deepClone, deepEquals and hash agree with node:util",

    fc.property(json, json, (a, b) => {
        const reordered = reverseKeys(a);

        expect(isDeepStrictEqual(deepClone(a), a)).toBe(true);
        expect(JSON.stringify(deepClone(a))).toBe(JSON.stringify(a));
        expect(deepEquals(a, reordered)).toBe(true);
        expect(hash(a)).toBe(hash(reordered));
        expect(deepEquals(a, b)).toBe(isDeepStrictEqual(a, b));
    }),
);

fuzz(
    "decodePointer reverses encodePointer",

    fc.property(fc.array(fc.oneof(fc.string({ unit: "binary" }), fc.stringMatching(/^[~/01]*$/))), (tokens) => {
        expect(decodePointer(encodePointer(tokens))).toEqual(tokens);
    }),
);

const wrapper = fc.constantFrom<(value: Json) => Json>(
    (value) => [value],
    (value) => [0, value, 1],
    (value) => ({ a: value }),
    (value) => ({ a: value, b: 0 }),
    (value) => [{ a: value }],
);

const nest = (value: Json, depth: number, wrap: (value: Json) => Json) => {
    for (let i = 0; i < depth; i++) value = wrap(value);
    return value;
};

const callDeeper = <T>(depth: number, run: () => T): T => (depth === 0 ? run() : callDeeper(depth - 1, run));

fuzz(
    "deep documents work at any depth",

    fc.property(
        json,
        json,
        wrapper,
        fc.integer({ min: 1, max: 40_000 }),
        fc.nat(2000),
        (oldValue, newValue, wrap, depth, stackDepth) => {
            const from = nest(oldValue, depth, wrap);
            const to = nest(newValue, depth, wrap);
            const isSame = isDeepStrictEqual(oldValue, newValue);

            expect(deepEquals(from, to)).toBe(isSame);
            expect(deepEquals(deepClone(from), from)).toBe(true);
            expect(callDeeper(stackDepth, () => hash(from))).toBe(hash(from));
            expect(deepEquals(apply(from, diff(from, to)), to)).toBe(true);
        },
    ),
);

import { afterEach, describe, expect, test } from "bun:test";
import { deepClone } from "./deepClone";
import { deepEquals } from "./deepEquals";
import type { Json } from "./types";

const flat = (size: number, last: Json = 0): Json =>
    Object.fromEntries(Array.from({ length: size }, (_, i) => [`k${i}`, i === size - 1 ? last : i]));

const reversed = (value: Json): Json => Object.fromEntries(Object.entries(value as object).reverse());

afterEach(() => {
    delete (Object.prototype as unknown as Record<string, unknown>).inherited;
});

describe("deepClone of arrays that start with an object", () => {
    test("keeps holes, undefined and the length", () => {
        const source = [{ a: 1 }, 1, 2, undefined, null, [3], 4] as Json[];
        delete source[2];
        source.length = 10;

        const clone = deepClone(source);
        expect(clone).toHaveLength(10);
        expect(Object.keys(clone)).toEqual(["0", "1", "3", "4", "5", "6"]);
        expect(clone).toStrictEqual(source);
        expect(clone[0]).not.toBe(source[0]);
        expect(clone[5]).not.toBe(source[5]);
    });

    test("copies later objects when the first element is not one", () => {
        for (const first of [1, null, "x"]) {
            const source: Json[] = [first, { a: [1] }];
            const clone = deepClone(source);
            expect(clone).toStrictEqual(source);
            expect(clone[1]).not.toBe(source[1]);
        }
    });
});

describe("deepEquals of objects", () => {
    test.each([1, 2, 3, 127, 128, 129, 2000])("%d keys", (size) => {
        expect(deepEquals(flat(size), flat(size))).toBe(true);
        expect(deepEquals(flat(size), reversed(flat(size)))).toBe(true);
        expect(deepEquals(flat(size), flat(size, "x"))).toBe(false);
        expect(deepEquals(flat(size), flat(size + 1))).toBe(false);
        expect(deepEquals(flat(size, { a: [1] }), flat(size, { a: [1] }))).toBe(true);
        expect(deepEquals(flat(size, { a: [1] }), flat(size, { a: [2] }))).toBe(false);
    });

    test("ignores enumerable keys on the prototype", () => {
        (Object.prototype as unknown as Record<string, unknown>).inherited = 1;
        expect(deepEquals({ a: 1 }, { a: 1 })).toBe(true);
        expect(deepEquals({}, {})).toBe(true);
        expect(deepEquals({ a: 1 }, { b: 1 })).toBe(false);
        expect(deepEquals({ a: 1 }, { inherited: 1 })).toBe(false);
        expect(deepEquals({ inherited: 1 }, { a: 1 })).toBe(false);
    });

    test("compares an own __proto__ key as data", () => {
        const parse = (value: number): Json => JSON.parse(`{"a":1,"__proto__":{"x":${value}}}`);
        expect(deepEquals(parse(1), parse(1))).toBe(true);
        expect(deepEquals(parse(1), parse(2))).toBe(false);
        expect(deepEquals(parse(1), { a: 1, b: 1 })).toBe(false);
        expect(deepEquals({ a: 1, b: 1 }, parse(1))).toBe(false);
    });

    test("takes linear time when the key order changes at every level", () => {
        const nest = (isReversed: boolean) => {
            let value: Json = 1;
            for (let i = 0; i < 1000; i++) value = isReversed ? { a: 1, c: 3, b: value } : { a: 1, b: value, c: 3 };
            return value;
        };
        expect(deepEquals(nest(false), nest(true))).toBe(true);
    });
});

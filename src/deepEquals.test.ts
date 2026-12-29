import { describe, expect, test } from "bun:test";
import { deepEquals, deepEqualsOnce, type Differences } from "./deepEquals";
import { deepFreeze } from "./deepFreeze";
import type { DeepReadonly, Json } from "./types";

describe("deepEqual", () => {
    test.each([
        ["equal numbers", 1, 1, true],
        ["different numbers", 1, 2, false],
        ["equal strings", "a", "a", true],
        ["different strings", "a", "b", false],
        ["equal booleans", true, true, true],
        ["different booleans", true, false, false],
        ["equal undefined", undefined, undefined, true],
        ["number vs string of same value", 1, "1", false],
        ["NaN vs NaN", NaN, NaN, false],

        ["null vs null", null, null, true],
        ["null vs undefined", null, undefined, false],
        ["null vs empty object", null, {}, false],

        ["equal flat objects", { a: 1, b: 2 }, { a: 1, b: 2 }, true],
        ["equal flat objects with different key order", { a: 1, b: 2 }, { b: 2, a: 1 }, true],
        ["flat objects with a different value", { a: 1, b: 2 }, { a: 1, b: 3 }, false],
        ["b has an extra key", { a: 1 }, { a: 1, b: 2 }, false],
        ["a has an extra key", { a: 1, b: 2 }, { a: 1 }, false],
        ["same key count, different key names", { a: 1, b: 2 }, { a: 1, c: 2 }, false],

        ["equal nested objects", { a: 1, b: { c: 2 } }, { a: 1, b: { c: 2 } }, true],
        ["different nested objects", { a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 } }, false],
        ["equal deeply nested objects", { a: { b: { c: { d: 1 } } } }, { a: { b: { c: { d: 1 } } } }, true],
        ["different deeply nested objects", { a: { b: { c: { d: 1 } } } }, { a: { b: { c: { d: 2 } } } }, false],

        ["equal arrays", [1, 2, 3], [1, 2, 3], true],
        ["arrays with a different element", [1, 2, 3], [1, 2, 4], false],
        ["b array shorter", [1, 2, 3], [1, 2], false],
        ["a array shorter", [1, 2], [1, 2, 3], false],
        ["equal empty arrays", [], [], true],
        ["empty object vs empty array", {}, [], false],
        ["empty array vs empty object", [], {}, false],
        ["object vs array with the same keys", { 0: 1 }, [1], false],
        ["array vs object with the same keys", [1], { 0: 1 }, false],
        ["nested empty object vs empty array", { a: {} }, { a: [] }, false],

        ["equal arrays of objects", [1, { a: 2 }, [3, 4]], [1, { a: 2 }, [3, 4]], true],
        ["different arrays of objects", [1, { a: 2 }, [3, 4]], [1, { a: 2 }, [3, 5]], false],
        ["equal objects containing arrays", { a: [1, 2, { b: 3 }] }, { a: [1, 2, { b: 3 }] }, true],
        ["different objects containing arrays", { a: [1, 2, { b: 3 }] }, { a: [1, 2, { b: 4 }] }, false],

        ["array vs array-like object", [1, 2], { 0: 1, 1: 2, length: 2 }, false],
        ["array-like object vs array", { 0: 1, 1: 2, length: 2 }, [1, 2], false],

        ["equal explicit undefined values", { a: undefined }, { a: undefined }, true],
        ["explicit undefined vs a value", { a: undefined }, { a: 1 }, false],
    ] as [name: string, a: Json, b: Json, expected: boolean][])("%s", (_name, a, b, expected) => {
        expect(deepEquals(a, b)).toBe(expected);
    });

    test("is correct at large scale (100k levels deep)", () => {
        const depth = 100_000;

        const makeDeep = () => {
            let obj: Json = {};
            for (let i = depth; i >= 0; i--) obj = { [`key_${i}`]: obj };
            return obj;
        };

        const a = makeDeep();
        const b = makeDeep();

        expect(deepEquals(a, b)).toBe(true);

        let ref: object = b;
        for (let i = 0; i < depth - 1; i++) ref = ref[`key_${i}` as never];
        ref[`key_${depth - 1}` as never] = 1 as never;
        expect(deepEquals(a, b)).toBe(false);
    });
});

describe("deepEqual - iterative fallback (fault injection)", () => {
    function makeOnceThrowingValue(realValue: Json): Json {
        let thrown = false;
        return Object.defineProperty({}, "trap", {
            enumerable: true,
            get() {
                if (!thrown) {
                    thrown = true;
                    throw new RangeError("simulated stack overflow");
                }
                return realValue;
            },
        }) as Json;
    }

    test("falls back correctly for equal nested arrays", () => {
        const a = { trap: makeOnceThrowingValue([1, 2, 3]) };
        const b = { trap: { trap: [1, 2, 3] } };
        expect(deepEquals(a, b)).toBe(true);
    });

    test("falls back correctly for arrays that differ in length", () => {
        const a = { trap: makeOnceThrowingValue([1, 2, 3]) };
        const b = { trap: { trap: [1, 2] } };
        expect(deepEquals(a, b)).toBe(false);
    });

    test("falls back correctly for arrays with a differing element", () => {
        const a = { trap: makeOnceThrowingValue([1, 2, 3]) };
        const b = { trap: { trap: [1, 2, 4] } };
        expect(deepEquals(a, b)).toBe(false);
    });

    test("falls back correctly for objects with a differing key set", () => {
        const a = { trap: makeOnceThrowingValue({ p: 1, q: 2 }) };
        const b = { trap: { trap: { p: 1, r: 2 } } };
        expect(deepEquals(a, b)).toBe(false);
    });

    test("falls back correctly for objects with differing key counts", () => {
        const a = { trap: makeOnceThrowingValue({ p: 1 }) };
        const b = { trap: { trap: { p: 1, q: 2 } } };
        expect(deepEquals(a, b)).toBe(false);
    });

    test("falls back correctly when a nested value is null vs a non-null object", () => {
        const a = { trap: makeOnceThrowingValue(null) };
        const b = { trap: { trap: { p: 1 } } };
        expect(deepEquals(a, b)).toBe(false);
    });

    test("falls back correctly for a differing primitive resolved through the fallback's own stack", () => {
        const a = { trap: makeOnceThrowingValue(5) };
        const b = { trap: { trap: 6 } };
        expect(deepEquals(a, b)).toBe(false);
    });

    test("does not swallow a non-RangeError exception", () => {
        const a = {
            get poison(): never {
                throw new TypeError("not a stack overflow");
            },
        };
        expect(() => deepEquals(a, { poison: 1 })).toThrow(TypeError);
    });
});

describe("deepEqual - readonly support", () => {
    test("compares two deeply-frozen equal values as equal", () => {
        const a = deepFreeze<Json>({ a: 1, b: { c: [1, 2, { d: 3 }] } });
        const b = deepFreeze<Json>({ a: 1, b: { c: [1, 2, { d: 3 }] } });
        expect(deepEquals(a, b)).toBe(true);
    });

    test("compares two deeply-frozen different values as unequal", () => {
        const a = deepFreeze<Json>({ a: 1, b: { c: [1, 2, { d: 3 }] } });
        const b = deepFreeze<Json>({ a: 1, b: { c: [1, 2, { d: 4 }] } });
        expect(deepEquals(a, b)).toBe(false);
    });

    test("compares a frozen value against a plain mutable value", () => {
        const a = deepFreeze<Json>({ a: 1, b: [1, 2] });
        const b = { a: 1, b: [1, 2] };
        expect(deepEquals(a, b)).toBe(true);
        expect(deepEquals(b, a)).toBe(true);
    });

    test("accepts readonly-typed arguments without a cast", () => {
        const a: DeepReadonly<Json> = deepFreeze({ a: 1 });
        const b: DeepReadonly<Json> = deepFreeze({ a: 1 });
        expect(deepEquals(a, b)).toBe(true);
    });
});

describe("deepEqual - key order", () => {
    test.each([
        ["reversed", { a: 1, b: { x: 1, y: 2 }, c: 3 }, { c: 3, b: { y: 2, x: 1 }, a: 1 }, true],
        ["different from the second key on", { a: 1, b: 2, c: 3 }, { a: 1, c: 3, b: 2 }, true],
        ["reversed, with a different value", { a: 1, b: 2, c: 3 }, { c: 3, b: 2, a: 0 }, false],
        ["different last key", { a: 1, b: 2 }, { a: 1, c: 2 }, false],
        ["different key after the order changes", { a: 1, b: 2, c: 3 }, { b: 2, a: 1, d: 3 }, false],
    ] as [string, Json, Json, boolean][])("%s", (_, a, b, expected) => {
        expect(deepEquals(a, b)).toBe(expected);
        expect(deepEquals(b, a)).toBe(expected);
    });

    test("an undefined value does not equal a missing key", () => {
        const a = { a: undefined, b: 1 } as unknown as Json;
        const b = { b: 1, c: undefined } as unknown as Json;
        expect(deepEquals(a, b)).toBe(false);
    });
});

describe("deepEqualsOnce", () => {
    test("remembers the different elements on the way to the first difference", () => {
        const a = [[1], [[1, 2]], [3]];
        const b = [[1], [[1, 9]], [4]];
        const found: Differences = {};
        expect(deepEqualsOnce(a, b, found)).toBe(false);
        expect([...(found.differences ?? [])]).toEqual([
            [a[1][0], b[1][0]],
            [a[1], b[1]],
        ]);
    });

    test("does not create a memory for members and primitives", () => {
        const found: Differences = {};
        expect(deepEqualsOnce({ a: { b: [1] } }, { a: { b: [2] } }, found)).toBe(false);
        expect(deepEqualsOnce([1], [1], found)).toBe(true);
        expect(found.differences).toBeUndefined();
    });

    test("an object remembered with one partner is still compared with others", () => {
        const shared = { v: [1] };
        const found: Differences = {};
        expect(deepEqualsOnce([shared], [{ v: [2] }], found)).toBe(false);
        expect(found.differences?.has(shared)).toBe(true);
        expect(deepEqualsOnce(shared, { v: [1] }, found)).toBe(true);
        expect(deepEqualsOnce(shared, { v: [3] }, found)).toBe(false);
        expect(deepEqualsOnce({ v: [1] }, shared, found)).toBe(true);
    });
});

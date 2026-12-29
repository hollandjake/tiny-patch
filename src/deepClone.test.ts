import { describe, expect, expectTypeOf, test } from "bun:test";
import { deepClone } from "./deepClone";
import { deepFreeze } from "./deepFreeze";
import type { DeepReadonly, Json } from "./types";

function expectSameKeyOrder(source: Json, clone: Json, path = "$"): void {
    const stack: Array<{ source: Json; clone: Json; path: string }> = [{ source, clone, path }];

    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
        const { source: currentSource, clone: currentClone, path: currentPath } = current;

        if (currentSource === null || typeof currentSource !== "object") continue;

        if (Array.isArray(currentSource)) {
            for (let i = 0; i < currentSource.length; i++) {
                stack.push({
                    source: currentSource[i],
                    clone: (currentClone as Json[])[i],
                    path: `${currentPath}[${i}]`,
                });
            }
            continue;
        }

        const sourceKeys = Object.keys(currentSource);
        const cloneKeys = Object.keys(currentClone as object);
        expect(cloneKeys, `key order at ${currentPath}`).toEqual(sourceKeys);

        for (const key of sourceKeys) {
            stack.push({
                source: currentSource[key],
                clone: (currentClone as Record<string, Json>)[key],
                path: `${currentPath}.${key}`,
            });
        }
    }
}

describe("deepClone", () => {
    describe("value correctness", () => {
        test.each([
            ["null", null],
            ["number", 42],
            ["string", "hi"],
            ["true", true],
            ["false", false],
            ["empty object", {}],
            ["empty array", []],
            ["nested", { a: 1, b: [1, 2, { c: null, d: "x" }], e: true }],
            ["array of arrays", [1, [2, [3, [4, [5]]]]]],
        ] satisfies Array<[string, Json]>)("clones %s to an equal value", (_label, value) => {
            expect(deepClone(value)).toEqual(value);
        });

        test("returns a distinct reference for containers (no aliasing)", () => {
            const src = { a: { b: [1, 2, { c: 3 }] } };
            const out = deepClone(src);
            expect(out).not.toBe(src);
            expect(out.a).not.toBe(src.a);
            expect(out.a.b).not.toBe(src.a.b);
            expect(out.a.b[2]).not.toBe(src.a.b[2]);
        });

        test("mutating the clone does not affect the source", () => {
            const src = { a: { b: [1, 2, { c: 3 }] } };
            const out = deepClone(src);
            (out.a.b[2] as { c: number }).c = 999;
            out.a.b.push(4);
            expect(src.a.b[2]).toEqual({ c: 3 });
            expect(src.a.b).toHaveLength(3);
        });

        test("preserves top-level undefined", () => {
            expect(deepClone(undefined)).toBeUndefined();
        });
    });

    describe("key order preservation", () => {
        test("preserves non-alphabetical string-key insertion order", () => {
            const src: Json = { zebra: 1, apple: 2, mango: 3, "": 4, _x: 5 };
            const out = deepClone(src);
            expect(Object.keys(out)).toEqual(["zebra", "apple", "mango", "", "_x"]);
            expectSameKeyOrder(src, out);
        });

        test("preserves order at every nesting level", () => {
            const src: Json = {
                b: { d: 1, c: 2, a: 3 },
                a: [
                    { y: 1, x: 2 },
                    { z: 3, w: 4 },
                ],
                m: 9,
            };
            expectSameKeyOrder(src, deepClone(src));
        });

        test("is order-consistent for integer-like keys (canonicalised identically in source and clone)", () => {
            const src: Json = { "10": 1, "2": 2, "1": 3, name: 4, "01": 5 };
            const out = deepClone(src);
            expect(Object.keys(out)).toEqual(Object.keys(src));
            expect(Object.keys(out)).toEqual(["1", "2", "10", "name", "01"]);
        });
    });

    describe("iterative fallback (fault injection)", () => {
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

        test("falls back correctly when the overflow occurs inside an object", () => {
            const src = { outer: makeOnceThrowingValue({ real: "value", nested: [1, 2, 3] }) };
            expect(deepClone(src)).toEqual({ outer: { trap: { real: "value", nested: [1, 2, 3] } } });
        });

        test("falls back correctly when the overflow occurs inside an array", () => {
            const src = [1, 2, makeOnceThrowingValue({ nested: [3, { deep: true }] })];
            expect(deepClone(src)).toEqual([1, 2, { trap: { nested: [3, { deep: true }] } }]);
        });

        test("preserves key order through the fallback", () => {
            const src = { z: 1, a: makeOnceThrowingValue({ y: 1, b: 2 }), m: 3 };
            expectSameKeyOrder(src, deepClone(src));
        });

        test("does not swallow a non-RangeError exception", () => {
            const src = {
                get poison(): never {
                    throw new TypeError("not a stack overflow");
                },
            };
            expect(() => deepClone(src)).toThrow(TypeError);
        });
    });
});

describe("deepClone - readonly support", () => {
    test("clones a deeply-frozen object without throwing", () => {
        const src = deepFreeze<Json>({ a: 1, b: { c: [1, 2, { d: 3 }] } });
        expect(deepClone(src)).toEqual({ a: 1, b: { c: [1, 2, { d: 3 }] } });
    });

    test("clones a deeply-frozen array without throwing", () => {
        const src = deepFreeze([1, { a: 2 }, [3, 4]]);
        expect(deepClone(src)).toEqual([1, { a: 2 }, [3, 4]]);
    });

    test("the clone of a frozen input is itself mutable", () => {
        const src = deepFreeze({ a: { b: 1 } });
        const clone = deepClone(src);

        expect(() => {
            clone.a.b = 2;
        }).not.toThrow();
        expect(clone.a.b).toBe(2);
        expect(src.a.b).toBe(1);
    });

    test("accepts a readonly-typed value without a cast", () => {
        const src: DeepReadonly<{ a: number; b: string[] }> = deepFreeze({ a: 1, b: ["x"] });
        const clone = deepClone(src);
        expectTypeOf(clone).toEqualTypeOf<{ a: number; b: string[] }>();
        expect(clone).toEqual({ a: 1, b: ["x"] });
    });

    test("still accepts an ordinary mutable value", () => {
        const src = { a: 1, b: ["x"] };
        expectTypeOf(deepClone(src)).toEqualTypeOf<{ a: number; b: string[] }>();
        expect(deepClone(src)).toEqual(src);
    });
});

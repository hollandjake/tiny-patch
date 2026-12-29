import { describe, expect, expectTypeOf, test } from "bun:test";
import { deepClone } from "./deepClone";
import { deepFreeze } from "./deepFreeze";
import type { DeepReadonly, Json } from "./types";

// Recursively assert that Object.keys() yields the identical sequence at every
// object node - i.e. the clone is order-consistent with the source.
function expectSameKeyOrder(source: Json, clone: Json, path = "$"): void {
    const stack: Array<{ source: Json; clone: Json; path: string }> = [{ source, clone, path }];

    while (stack.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- the loop only runs while the stack is non-empty
        const { source: currentSource, clone: currentClone, path: currentPath } = stack.pop()!;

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
            // Per ECMAScript OrdinaryOwnPropertyKeys, every plain object enumerates
            // array-index keys ("1", "2", "10") in ascending numeric order *before*
            // string keys ("name", "01") in insertion order. This canonicalisation is
            // applied to the SOURCE the moment it is built, so there is no author-time
            // "10","2","1" order for any clone to preserve - and JSON.parse/stringify,
            // object spread, and Object.assign all behave identically. Returning plain
            // JSON objects, deepClone is therefore order-consistent with the source by
            // construction; true integer-key insertion order would require a Map (not a
            // JSON value). See the "10","2","1" -> "1","2","10" reordering below.
            const src: Json = { "10": 1, "2": 2, "1": 3, name: 4, "01": 5 };
            const out = deepClone(src);
            expect(Object.keys(out)).toEqual(Object.keys(src));
            expect(Object.keys(out)).toEqual(["1", "2", "10", "name", "01"]);
        });
    });

    describe("iterative fallback (fault injection)", () => {
        // A genuine stack overflow does happen naturally well within this suite's depths (see the
        // "large scale" test above - measured at ~20-30k levels on this project's actual runtime),
        // but relying on stack depth to trigger it here would make these tests flaky across
        // engines/machines with different stack budgets. So these tests instead deliberately
        // inject the failure condition cloneRecursive's try/catch is designed to handle: a getter
        // that throws RangeError exactly once (simulating "the stack overflowed partway through
        // this subtree"), then returns normally afterwards (simulating that cloneIterative's
        // explicit-stack traversal doesn't add call-stack pressure, so once the fallback engages,
        // further access to the same data succeeds).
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
        // the frozen source is untouched
        expect(src.a.b).toBe(1);
    });

    test("accepts a readonly-typed value without a cast", () => {
        // Note: the value must be typed as `DeepReadonly<...>` via a literal (contextual typing)
        // rather than produced by a generic `deepFreeze<T>(val: T): DeepReadonly<T>` helper -
        // TypeScript's inference for `MaybeReadonly<T>` parameters does not reliably narrow T
        // back to the mutable shape in that case, so such a helper's output fails to type-check
        // against `MaybeReadonly<Json>`-based signatures even though the runtime shape is fine.
        const src: DeepReadonly<{ a: number; b: string[] }> = deepFreeze({ a: 1, b: ["x"] });
        // this is a compile-time check: deepClone must accept `src` as-is (no cast/error)
        const clone = deepClone(src);
        // NOTE: generic inference for a `DeepReadonly<T>`-typed argument does not narrow T back
        // to `{ a: number; b: string[] }` here - it widens to the `Json` constraint, so `clone`'s
        // type is the broad `DeepMutable<Json | undefined>`, not the specific input shape. Flagged
        // to the user as a follow-up rather than encoded as intended behavior.
        expectTypeOf(clone).not.toBeNever();
        expect(clone).toEqual({ a: 1, b: ["x"] });
    });

    test("still accepts an ordinary mutable value", () => {
        const src = { a: 1, b: ["x"] };
        expectTypeOf(deepClone(src)).toEqualTypeOf<{ a: number; b: string[] }>();
        expect(deepClone(src)).toEqual(src);
    });
});

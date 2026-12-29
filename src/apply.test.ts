import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { deepFreeze } from "./deepFreeze";
import { MissingError, TestError } from "./error";
import type { Json } from "./types";

describe("Spec Compliance", () => {
    test("A.1 - Adding an Object Member", () => {
        const a = { foo: "bar" };
        expect(apply(a, [{ op: "add", path: "/baz", value: "qux" }])).toEqual({ foo: "bar", baz: "qux" });
        expect(a).toEqual({ foo: "bar" });
    });
    test("A.2 - Adding an Array Element", () => {
        const a = { foo: ["bar", "baz"] };
        expect(apply(a, [{ op: "add", path: "/foo/1", value: "qux" }])).toEqual({ foo: ["bar", "qux", "baz"] });
        expect(a).toEqual({ foo: ["bar", "baz"] });
    });
    test("A.3 - Removing an Object Member", () => {
        const a = { baz: "qux", foo: "bar" };
        expect(apply(a, [{ op: "remove", path: "/baz" }])).toEqual({ foo: "bar" });
        expect(a).toEqual({ baz: "qux", foo: "bar" });
    });
    test("A.4 - Removing an Array Element", () => {
        const a = { foo: ["bar", "qux", "baz"] };
        expect(apply(a, [{ op: "remove", path: "/foo/1" }])).toEqual({ foo: ["bar", "baz"] });
        expect(a).toEqual({ foo: ["bar", "qux", "baz"] });
    });
    test("A.5 - Replacing a Value", () => {
        const a = { baz: "qux", foo: "bar" };
        expect(apply(a, [{ op: "replace", path: "/baz", value: "boo" }])).toEqual({ baz: "boo", foo: "bar" });
        expect(a).toEqual({ baz: "qux", foo: "bar" });
    });
    test("A.6 - Moving a Value", () => {
        const a = {
            foo: { bar: "baz", waldo: "fred" },
            qux: { corge: "grault" },
        };
        expect(apply(a, [{ op: "move", from: "/foo/waldo", path: "/qux/thud" }])).toEqual({
            foo: { bar: "baz" },
            qux: { corge: "grault", thud: "fred" },
        });
        expect(a).toEqual({
            foo: { bar: "baz", waldo: "fred" },
            qux: { corge: "grault" },
        });
    });
    test("A.7 - Moving an Array Element", () => {
        const a = { foo: ["all", "grass", "cows", "eat"] };
        expect(apply(a, [{ op: "move", from: "/foo/1", path: "/foo/3" }])).toEqual({
            foo: ["all", "cows", "eat", "grass"],
        });
        expect(a).toEqual({ foo: ["all", "grass", "cows", "eat"] });
    });
    test("A.8 - Testing a Value: Success", () => {
        const a = { baz: "qux", foo: ["a", 2, "c"] };
        expect(() =>
            apply(a, [
                { op: "test", path: "/baz", value: "qux" },
                { op: "test", path: "/foo/1", value: 2 },
            ]),
        ).not.toThrow();
        expect(a).toEqual({ baz: "qux", foo: ["a", 2, "c"] });
    });
    test("A.9 - Testing a Value: Error", () => {
        const a = { baz: "qux" };
        expect(() => apply(a, [{ op: "test", path: "/baz", value: "bar" }])).toThrow();
        expect(a).toEqual({ baz: "qux" });
    });
    test("A.10 - Adding a Nested Member Object", () => {
        const a = { foo: "bar" };
        expect(apply(a, [{ op: "add", path: "/child", value: { grandchild: {} } }])).toEqual({
            foo: "bar",
            child: { grandchild: {} },
        });
        expect(a).toEqual({ foo: "bar" });
    });
    test("A.11 - Ignoring Unrecognized Elements", () => {
        const a = { foo: "bar" };
        expect(apply(a, [{ op: "add", path: "/baz", value: "qux", xyz: 123 } as never])).toEqual({
            foo: "bar",
            baz: "qux",
        });
        expect(a).toEqual({ foo: "bar" });
    });
    test("A.12 - Adding to a Nonexistent Target", () => {
        const a = { foo: "bar" };

        expect(() => apply(a, [{ op: "add", path: "/baz/bat", value: "qux" }])).toThrow();
        expect(a).toEqual({ foo: "bar" });
    });
    test("A.13 - Invalid JSON Patch Document", () => {
        const a = { foo: "bar" };
        expect(() => apply(a, [{ op: "INVALID", path: "/baz", value: "qux" } as never])).toThrow();
        expect(a).toEqual({ foo: "bar" });
    });
    test("A.14 - ~ Escape Ordering", () => {
        const a = { "/": 9, "~1": 10 };
        expect(() => apply(a, [{ op: "test", path: "/~01", value: 10 }])).not.toThrow();
        expect(a).toEqual({ "/": 9, "~1": 10 });
    });
    test("A.15 - Comparing Strings and Numbers", () => {
        const a = { "/": 9, "~1": 10 };
        expect(() => apply(a, [{ op: "test", path: "/~01", value: "10" }])).toThrow();
        expect(a).toEqual({ "/": 9, "~1": 10 });
    });
    test("A.16 - Adding an Array Value", () => {
        const a = { foo: ["bar"] };
        expect(apply(a, [{ op: "add", path: "/foo/-", value: ["abc", "def"] }])).toEqual({
            foo: ["bar", ["abc", "def"]],
        });
        expect(a).toEqual({ foo: ["bar"] });
    });
    test("4.4 - move when from not exist", () => {
        const a = { foo: ["bar"] };
        expect(() => apply(a, [{ op: "move", from: "/bar", path: "/foo" }])).toThrow();
    });
});

describe("Extended Spec", () => {
    test("E.1 - Patch values are cloned", () => {
        const a = {};
        const obj = { bar: "baz" };

        expect(
            apply(a, [
                { op: "add", path: "/foo", value: obj },
                { op: "replace", path: "/foo/bar", value: "qux" },
            ]),
        ).toEqual({ foo: { bar: "qux" } });

        expect(obj).toEqual({ bar: "baz" });
    });
    describe("E.2 - Replace root", () => {
        test.for([[null], [undefined], [true], [() => {}], ["a"], [0], [[]], [{ a: "a" }]] as [Json][])(
            "%o -> {}",
            ([a]) => {
                expect(apply(a, [{ op: "replace", path: "", value: {} }])).toEqual({});
            },
        );
    });
    describe("E.4 - Remove root", () => {
        test.for([[null], [true], ["a"], [0], [[1, 2]], [{ a: "a" }]] as [Json][])("%o -> undefined", ([a]) => {
            expect(apply(a, [{ op: "remove", path: "" }])).toBeUndefined();
        });

        test("move from the root removes the root first, then fails to resolve the destination against it", () => {
            const a = { foo: {} };
            expect(() => apply(a, [{ op: "move", from: "", path: "/foo" }])).toThrow(MissingError);
        });

        test("moving the root onto itself is a no-op", () => {
            const a = { foo: {} };
            expect(apply(a, [{ op: "move", from: "", path: "" }])).toEqual({ foo: {} });
        });
    });
    describe("E.3 - Key order preservation on move", () => {
        test("disabled by default: renaming a key in place moves it to the end", () => {
            const a = { a: 1, b: 2, c: 3 };
            const result = apply(a, [{ op: "move", from: "/b", path: "/x" }]);
            expect(Object.keys(result as any)).toEqual(["a", "c", "x"]);
            expect(result).toEqual({ a: 1, c: 3, x: 2 });
        });
        test("renaming a key in place keeps its original position", () => {
            const a = { a: 1, b: 2, c: 3 };
            const result = apply(a, [{ op: "move", from: "/b", path: "/x" }], { preserveKeyOrder: true });
            expect(Object.keys(result as any)).toEqual(["a", "x", "c"]);
            expect(result).toEqual({ a: 1, x: 2, c: 3 });
        });
        test("preserves order for a nested rename too", () => {
            const a = { foo: { bar: { a: 1, baz: "hi", c: 3 } } };
            const result = apply(a, [{ op: "move", from: "/foo/bar/baz", path: "/foo/bar/biz" }], {
                preserveKeyOrder: true,
            });
            expect(Object.keys((result as any).foo.bar)).toEqual(["a", "biz", "c"]);
            expect(result).toEqual({ foo: { bar: { a: 1, biz: "hi", c: 3 } } });
        });
        test("moving a key onto itself is a no-op, position included", () => {
            const a = { a: 1, b: 2, c: 3 };
            const result = apply(a, [{ op: "move", from: "/b", path: "/b" }], { preserveKeyOrder: true });
            expect(Object.keys(result as any)).toEqual(["a", "b", "c"]);
            expect(result).toEqual({ a: 1, b: 2, c: 3 });
        });
        test("moving a key onto a different existing key overwrites in place", () => {
            const a = { a: 1, b: 2, c: 3 };
            const result = apply(a, [{ op: "move", from: "/a", path: "/c" }], { preserveKeyOrder: true });
            expect(Object.keys(result as any)).toEqual(["b", "c"]);
            expect(result).toEqual({ b: 2, c: 1 });
        });
        test("moving between different objects still appends at the destination", () => {
            const a = { foo: { bar: "baz", waldo: "fred" }, qux: { corge: "grault" } };
            const result = apply(a, [{ op: "move", from: "/foo/waldo", path: "/qux/thud" }], {
                preserveKeyOrder: true,
            });
            expect(Object.keys((result as any).qux)).toEqual(["corge", "thud"]);
        });
    });
});

describe("readonly support", () => {
    test("applies a patch to a deeply-frozen target without throwing", () => {
        const a = deepFreeze<Json>({ foo: "bar", nested: { list: [1, 2, 3] } });
        const result = apply(a, [{ op: "add", path: "/baz", value: "qux" }]);
        expect(result).toEqual({ foo: "bar", nested: { list: [1, 2, 3] }, baz: "qux" });
        expect(a).toEqual({ foo: "bar", nested: { list: [1, 2, 3] } });
    });

    test("the result of applying to a frozen target is itself mutable", () => {
        const a = deepFreeze({ foo: "bar" });
        const result = apply(a, [{ op: "replace", path: "/foo", value: "baz" }]) as any;
        expect(() => {
            result.foo = "mutated";
        }).not.toThrow();
        expect(result.foo).toBe("mutated");
    });

    test("still accepts an ordinary mutable target", () => {
        const a = { foo: "bar" };
        expect(apply(a, [{ op: "add", path: "/baz", value: "qux" }])).toEqual({ foo: "bar", baz: "qux" });
    });
});

describe("copying the target", () => {
    const pass = { op: "test" as const, path: "/foo", value: { bar: [1] } };

    test.each([1, 2])("%i passing tests and nothing else still return a deep copy", (count) => {
        const a = { foo: { bar: [1] } };
        const result = apply(a, Array(count).fill(pass)) as typeof a;
        expect(result).toEqual(a);
        expect(result).not.toBe(a);
        expect(result.foo).not.toBe(a.foo);
        expect(result.foo.bar).not.toBe(a.foo.bar);
    });

    test("ops after a leading test do not touch the target", () => {
        const a = deepFreeze<Json>({ foo: { bar: [1] } });
        const after = { ...pass, value: { bar: [1, 2] } };
        expect(apply(a, [pass, { op: "add", path: "/foo/bar/-", value: 2 }, after])).toEqual({ foo: { bar: [1, 2] } });
    });

    test("replacing the root shares nothing with the target or the patch", () => {
        const a = deepFreeze<Json>({ foo: { bar: [1] } });
        const value: Json = { baz: {} };
        deepFreeze(value);
        const result = apply(a, [pass, { op: "replace", path: "", value }, { op: "add", path: "/baz/qux", value: 1 }]);
        expect(result).toEqual({ baz: { qux: 1 } });
        expect(value).toEqual({ baz: {} });
    });

    test("replacing an empty key does not touch the target", () => {
        const a = { "": 1, foo: { bar: [1] } };
        const result = apply(a, [pass, { op: "replace", path: "/", value: 2 }]) as typeof a;
        expect(result).toEqual({ "": 2, foo: { bar: [1] } });
        expect(a[""]).toBe(1);
        expect(result.foo).not.toBe(a.foo);
    });

    test("a failed test exposes a copy of the value, not the target's own object", () => {
        const a = { foo: { bar: [1] } };
        let error: unknown;
        try {
            apply(a, [{ op: "test", path: "/foo", value: 1 }]);
        } catch (e) {
            error = e;
        }
        expect(error).toBeInstanceOf(TestError);
        const { actual } = error as TestError;
        expect(actual).toEqual(a.foo);
        expect(actual).not.toBe(a.foo);
        expect((actual as typeof a.foo).bar).not.toBe(a.foo.bar);
    });

    test("a failed leading test does not read the rest of the target", () => {
        const a = {
            version: 1,
            get rows(): Json {
                throw new Error("read");
            },
        };
        expect(() => apply(a, [{ op: "test", path: "/version", value: 2 }])).toThrow(TestError);
    });
});

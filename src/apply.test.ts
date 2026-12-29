import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { deepFreeze } from "./deepFreeze";
import { MissingError, PointerError, TestError } from "./error";
import type { Op } from "./patch";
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
        describe("long runs of renames without preserving order", () => {
            const target = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, i]));
            const renames = Object.keys(target).map((key): Op => ({
                op: "move",
                from: `/o/${key}`,
                path: `/o/n_${key}`,
            }));

            test("appends the new keys in the order of the patch", () => {
                const patch = [...renames.slice(10).reverse(), ...renames.slice(0, 5)];
                const result = apply({ o: target }, patch) as { o: Record<string, Json> };
                const expected = [
                    ...Array.from({ length: 5 }, (_, i) => `"k${i + 5}":${i + 5}`),
                    ...Array.from({ length: 40 }, (_, i) => `"n_k${49 - i}":${49 - i}`),
                    ...Array.from({ length: 5 }, (_, i) => `"n_k${i}":${i}`),
                ];
                expect(JSON.stringify(result.o)).toBe(`{${expected.join()}}`);
                expect(Object.keys(target)).toHaveLength(50);
            });

            test("a rename that fails part way through still throws", () => {
                const patch: Op[] = [...renames, { op: "move", from: "/o/k0", path: "/o/z" }];
                expect(() => apply({ o: target }, patch)).toThrow("Value required at path: 'o,k0'");
            });
        });
        describe("runs of renames within one object", () => {
            const move = (from: string, path: string): Op => ({ op: "move", from, path });
            const base = { a: 1, b: 2, c: 3, d: 4 };

            test.for<[string, Json, Op[], string]>([
                ["one", base, [move("/b", "/x")], '{"a":1,"x":2,"c":3,"d":4}'],
                ["two", base, [move("/c", "/y"), move("/a", "/x")], '{"x":1,"b":2,"y":3,"d":4}'],
                [
                    "minified",
                    base,
                    [
                        [">", "/c", "/y"],
                        [">", "/a", "/x"],
                    ],
                    '{"x":1,"b":2,"y":3,"d":4}',
                ],
                [
                    "nested, followed by another op",
                    { o: base, p: 1 },
                    [move("/o/a", "/o/x"), move("/o/b", "/o/y"), { op: "remove", path: "/o/x" }],
                    '{"o":{"y":2,"c":3,"d":4},"p":1}',
                ],
                [
                    "switching to another object",
                    { o: base, p: { a: 1, b: 2 } },
                    [move("/o/a", "/o/x"), move("/o/b", "/o/y"), move("/p/a", "/p/x"), move("/p/b", "/o/z")],
                    '{"o":{"x":1,"y":2,"c":3,"d":4,"z":2},"p":{"x":1}}',
                ],
                ["chained", base, [move("/a", "/x"), move("/x", "/y"), move("/y", "/z")], '{"z":1,"b":2,"c":3,"d":4}'],
                ["onto a freed key", base, [move("/a", "/x"), move("/b", "/a")], '{"x":1,"a":2,"c":3,"d":4}'],
                ["onto an existing key", base, [move("/a", "/x"), move("/b", "/d")], '{"x":1,"c":3,"d":2}'],
                ["onto a key added by the run", base, [move("/a", "/x"), move("/b", "/x")], '{"x":2,"c":3,"d":4}'],
                [
                    "onto itself",
                    base,
                    [move("/a", "/x"), move("/b", "/b"), move("/c", "/z")],
                    '{"x":1,"b":2,"z":3,"d":4}',
                ],
                [
                    "from integer-like keys",
                    { 1: "one", 2: "two", a: 1 },
                    [move("/1", "/x"), move("/2", "/y")],
                    '{"y":"two","x":"one","a":1}',
                ],
                ["to integer-like keys", base, [move("/a", "/5"), move("/b", "/3")], '{"3":2,"5":1,"c":3,"d":4}'],
                [
                    "escaped keys",
                    { "a/b": 1, "c~d": 2 },
                    [move("/a~1b", "/x~1"), move("/c~0d", "/y~0")],
                    '{"x/":1,"y~":2}',
                ],
                ["from an empty key", { a: 1, "": 2 }, [move("/", "/x"), move("/a", "/y")], '{"y":1,"x":2}'],
                ["first onto an empty key", base, [move("/a", "/"), move("/b", "/x")], '{"":1,"x":2,"c":3,"d":4}'],
                ["later onto an empty key", base, [move("/a", "/x"), move("/b", "/")], '{"x":1,"":2,"c":3,"d":4}'],
                [
                    "below an empty key",
                    { "": base },
                    [move("//a", "//"), move("//b", "//y")],
                    '{"":{"":1,"y":2,"c":3,"d":4}}',
                ],
                ["to -", base, [move("/a", "/x"), move("/b", "/-")], '{"x":1,"-":2,"c":3,"d":4}'],
                ["from -", { a: 1, "-": 2 }, [move("/a", "/x"), move("/-", "/y")], '{"x":1,"y":2}'],
                [
                    "below a - key",
                    { "-": base },
                    [move("/-/a", "/-/x"), move("/-/b", "/-/y")],
                    '{"-":{"x":1,"y":2,"c":3,"d":4}}',
                ],
                [
                    "between a key and its empty child",
                    { a: { "": 1, b: 2 }, c: 3 },
                    [move("/a/", "/a/x"), move("/a/b", "/a/"), move("/a", "/z")],
                    '{"z":{"x":1,"":2},"c":3}',
                ],
            ])("%s", ([, target, patch, expected]) => {
                expect(JSON.stringify(apply(target, patch, { preserveKeyOrder: true }))).toBe(expected);
            });

            const add = (path: string, value: Json): Op => ({ op: "add", path, value });
            test.for<[string, Json, Op[], string, string]>([
                [
                    "a new key",
                    base,
                    [move("/a", "/x"), add("/n", 9), move("/b", "/y")],
                    '{"x":1,"y":2,"c":3,"d":4,"n":9}',
                    '{"c":3,"d":4,"x":1,"n":9,"y":2}',
                ],
                [
                    "a new key that is renamed next",
                    base,
                    [move("/a", "/x"), add("/n", 9), move("/n", "/m"), move("/b", "/y")],
                    '{"x":1,"y":2,"c":3,"d":4,"m":9}',
                    '{"c":3,"d":4,"x":1,"m":9,"y":2}',
                ],
                [
                    "a freed key",
                    base,
                    [move("/a", "/x"), add("/a", 9), move("/b", "/y"), move("/a", "/z")],
                    '{"x":1,"y":2,"c":3,"d":4,"z":9}',
                    '{"c":3,"d":4,"x":1,"y":2,"z":9}',
                ],
                [
                    "an existing key",
                    base,
                    [move("/a", "/x"), add("/b", 9), move("/b", "/y")],
                    '{"x":1,"y":9,"c":3,"d":4}',
                    '{"c":3,"d":4,"x":1,"y":9}',
                ],
                [
                    "a key added by the run",
                    base,
                    [move("/a", "/x"), add("/x", 9), move("/b", "/y")],
                    '{"x":9,"y":2,"c":3,"d":4}',
                    '{"c":3,"d":4,"x":9,"y":2}',
                ],
                [
                    "integer-like, empty and - keys",
                    base,
                    [move("/a", "/7"), add("/", 8), add("/-", 9), add("/5", 0), move("/b", "/y")],
                    '{"5":0,"7":1,"y":2,"c":3,"d":4,"":8,"-":9}',
                    '{"5":0,"7":1,"c":3,"d":4,"":8,"-":9,"y":2}',
                ],
                [
                    "a key inside a renamed value",
                    { a: { k: 1 }, b: 2 },
                    [move("/a", "/x"), add("/x/n", 9), move("/b", "/y")],
                    '{"x":{"k":1,"n":9},"y":2}',
                    '{"x":{"k":1,"n":9},"y":2}',
                ],
            ])("adding %s between renames", ([, target, patch, ordered, unordered]) => {
                const padding = Array.from({ length: 40 }, (): Op => ({ op: "test", path: "/zz", value: 0 }));
                const run = (ops: Op[], preserveKeyOrder: boolean) =>
                    JSON.stringify(apply(target, ops, { preserveKeyOrder }));
                expect(run(patch, true)).toBe(ordered);
                expect(run(patch, false)).toBe(unordered);
                expect(run([add("/zz", 0), ...padding, { op: "remove", path: "/zz" }, ...patch], false)).toBe(
                    unordered,
                );
            });

            test("does not share an added value with the patch", () => {
                const value = { deep: [1] };
                const patch = [move("/a", "/x"), add("/n", value), move("/b", "/y")];
                const result = apply(base, patch, { preserveKeyOrder: true }) as { n: Json };
                expect(result.n).toEqual(value);
                expect(result.n).not.toBe(value);
            });

            test("keeps an own __proto__ key", () => {
                const target = JSON.parse('{"a":1,"__proto__":{"p":1},"b":2}');
                const result = apply(target, [move("/a", "/x"), move("/b", "/y")], { preserveKeyOrder: true });
                expect(JSON.stringify(result)).toBe('{"x":1,"__proto__":{"p":1},"y":2}');
            });

            test.for<[string, Op, new (...args: any[]) => Error, string]>([
                ["a missing key", move("/nope", "/y"), MissingError, "Value required at path: 'nope'"],
                ["an already renamed key", move("/a", "/y"), MissingError, "Value required at path: 'a'"],
                [
                    "from __proto__",
                    move("/__proto__", "/y"),
                    PointerError,
                    "Forbidden key '__proto__' in pointer '__proto__'",
                ],
                [
                    "to __proto__",
                    move("/b", "/__proto__"),
                    PointerError,
                    "Forbidden key '__proto__' in pointer '__proto__'",
                ],
            ])("still throws part way through for %s", ([, op, errorClass, message]) => {
                const run = () => apply(base, [move("/c", "/w"), move("/a", "/x"), op], { preserveKeyOrder: true });
                expect(run).toThrow(errorClass);
                expect(run).toThrow(message);
            });

            test("does not read '-' in 'from' as the same element in 'path'", () => {
                const patch = [move("/l/-/a", "/l/0/x"), move("/l/-/b", "/l/-/y")];
                expect(() => apply({ l: [{ a: 1, b: 2 }] }, patch, { preserveKeyOrder: true })).toThrow(MissingError);
            });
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

describe("many changes in a large array", () => {
    const rows = (n: number): Json[] => Array.from({ length: n }, (_, id) => ({ id }));
    const removals = (count: number, distance: number): Op[] =>
        Array.from({ length: count }, (_, i) => ({ op: "remove", path: `/list/${i * (distance - 1)}` }));

    test.each([
        [4095, 100],
        [4096, 100],
        [4097, 100],
        [5000, 15],
        [5000, 16],
        [5000, 33],
        [5000, 500],
    ])("removes every 10th of %i rows, %i times", (length, count) => {
        const list = rows(length);
        const expected = list.filter((_, i) => i % 10 !== 0 || i >= count * 10);
        expect(apply({ list }, removals(count, 10))).toEqual({ list: expected });
        expect(list).toHaveLength(length);
    });

    test("adds and removes in one run, also at the end", () => {
        const list = rows(5000);
        const expected = [...list];
        const patch: Op[] = [];
        for (let i = 0; i < 40; i++) {
            patch.push(
                { op: "remove", path: `/list/${i * 50}` },
                { op: "add", path: `/list/${i * 50 + 1}`, value: { i } },
            );
            expected.splice(i * 50, 1);
            expected.splice(i * 50 + 1, 0, { i });
        }
        for (let i = 0; i < 20; i++) {
            patch.push({ op: "add", path: `/list/${5000 + i}`, value: i });
            expected.push(i);
        }
        expect(apply({ list }, patch)).toEqual({ list: expected });
    });

    test("continues after a run is interrupted", () => {
        const list = rows(5000);
        const patch: Op[] = [
            ...removals(50, 10),
            { op: "replace", path: "/list/0/id", value: "edited" },
            { op: "remove", path: "/list/3" },
            ...removals(50, 10),
        ];
        const expected = structuredClone(list) as { id: Json }[];
        for (let i = 0; i < 50; i++) expected.splice(i * 9, 1);
        expected[0].id = "edited";
        expected.splice(3, 1);
        for (let i = 0; i < 50; i++) expected.splice(i * 9, 1);
        expect(apply({ list }, patch)).toEqual({ list: expected });
    });

    test.each([
        ["past the end", { op: "remove", path: "/list/4950" }, MissingError],
        ["add past the end", { op: "add", path: "/list/4951", value: 1 }, MissingError],
        ["not a number", { op: "remove", path: "/list/x" }, PointerError],
        ["with a leading zero", { op: "remove", path: "/list/04000" }, PointerError],
    ] as [string, Op, typeof MissingError | typeof PointerError][])(
        "throws for an index %s in a run",
        (_, op, error) => {
            const list = rows(5000);
            expect(() => apply({ list }, [...removals(50, 10), op, ...removals(20, 10)])).toThrow(error);
            expect(list).toHaveLength(5000);
        },
    );

    test("does not share added values with the patch", () => {
        const value = { a: 1 };
        const patch = Array.from({ length: 40 }, (_, i): Op => ({ op: "add", path: `/${i}`, value }));
        const result = apply(rows(5000), patch) as Json[];
        expect(result[0]).toEqual(value);
        expect(result[0]).not.toBe(value);
        expect(result[1]).not.toBe(result[0]);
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

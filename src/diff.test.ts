import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { deepEquals } from "./deepEquals";
import { deepFreeze } from "./deepFreeze";
import { diff, type DiffOptions } from "./diff";
import { hash } from "./hash";
import type { Maxi } from "./patch";
import type { Json, JsonArray, JsonObject } from "./types";

const nullA = null;
const nullB = null;
const booleanA = true;
const booleanB = false;
const numberA = 1;
const numberB = 2;
const stringA = "hello";
const stringB = "world";
const objA = { some_key: "some_val" };
const objB = { some_other_key: "some_other_val" };

const arrayA: JsonArray = [nullA, booleanA, numberA, stringA, objA];
const arrayB: JsonArray = [nullB, booleanB, numberB, stringB, objB];

const metaA: JsonObject = {
    string: stringA,
    number: numberA,
    boolean: booleanA,
    object: objA,
    null: nullA,
    array: arrayA,
};
const metaB: JsonObject = {
    string: stringB,
    number: numberB,
    boolean: booleanB,
    object: objB,
    null: nullB,
    array: arrayB,
};

describe("diff", () => {
    test.for([
        [undefined, null],
        [null, undefined],
        [true, false],
        [1, 2],
        [1, -1],
        ["", "a"],
        ["a", "b"],
        [{ a: "a" }, { a: "b" }],
        [{ a: "a" }, { a: { b: "c" } }],
        [{ a: { b: "c" } }, { a: { b: "d" } }],
        [
            { a: "a", b: "b" },
            { a: "b", b: "a" },
        ],
        [{}, { a: "b" }],
        [[], [1, 2, 3]],
        [
            [1, 2],
            [1, 2, 3, 4],
        ],
        [[1], [1, 2]],
        [
            [objA, 2, 3],
            [objB, 2, 3],
        ],
        [
            [1, 2, 3],
            [2, 1, 3],
        ],
        [[objA], [objA, objA]],
        [metaA, metaB],
    ] as [Json, Json][])("(%s, %s)", ([a, b]) => {
        const patch = diff(a, b);
        expect(apply(a, patch)).toEqual(b);
    });
});

describe("diff - array sorting scale", () => {
    test("round-trips a large (native-sort path) array with no changes", () => {
        const a: JsonArray = Array.from({ length: 300 }, (_, i) => i);
        const b: JsonArray = [...a];
        const patch = diff(a, b);
        expect(apply(a, patch)).toEqual(b);
    });

    test("round-trips a large (native-sort path) array that's fully reversed", () => {
        const a: JsonArray = Array.from({ length: 300 }, (_, i) => i);
        const b: JsonArray = [...a].reverse();
        const patch = diff(a, b);
        expect(apply(a, patch)).toEqual(b);
    });

    test("round-trips a large array with scattered adds/removes/replaces", () => {
        const a: JsonArray = Array.from({ length: 200 }, (_, i) => ({ id: i, val: `v${i}` }));
        const b: JsonArray = a
            .filter((_, i) => i % 3 !== 0)
            .map((v, i) => (i % 5 === 0 ? { ...(v as JsonObject), val: "changed" } : v))
            .concat([{ id: 999, val: "new" }]);
        const patch = diff(a, b);
        expect(apply(a, patch)).toEqual(b);
    });

    test("round-trips a small array with many duplicate values (stresses tie-breaking)", () => {
        const a: JsonArray = Array.from({ length: 20 }, (_, i) => (i % 3 === 0 ? "dup" : i));
        const b: JsonArray = [...a].reverse();
        const patch = diff(a, b);
        expect(apply(a, patch)).toEqual(b);
    });

    test("round-trips a large array with many duplicate values (native-sort path + tie-breaking)", () => {
        const a: JsonArray = Array.from({ length: 200 }, (_, i) => (i % 4 === 0 ? "dup" : i));
        const b: JsonArray = [...a].reverse();
        const patch = diff(a, b);
        expect(apply(a, patch)).toEqual(b);
    });

    test("round-trips arrays whose lengths straddle the insertion-sort/native-sort threshold (127, 128, 129)", () => {
        for (const n of [127, 128, 129]) {
            const a: JsonArray = Array.from({ length: n }, (_, i) => i);
            const b: JsonArray = [...a].reverse();
            const patch = diff(a, b);
            expect(apply(a, patch)).toEqual(b);
        }
    });
});

describe("diff - deep recursion safety", () => {
    const depth = 2000;

    function makeDeep(leaf: Json): Json {
        let obj: Json = leaf;
        for (let i = depth; i >= 0; i--) obj = { [`key_${i}`]: obj };
        return obj;
    }

    function runWithLittleStack<T>(run: () => T, freeShare = 0.05): T {
        let deepestFrame = 0;
        let hasRun = false;

        function descend(frame: number): T {
            deepestFrame = frame;
            try {
                return descend(frame + 1);
            } catch (e) {
                if (hasRun || frame > deepestFrame * (1 - freeShare)) throw e;
                hasRun = true;
                return run();
            }
        }

        return descend(0);
    }

    function expectReplacedPartWay(patch: ReturnType<typeof diff>, parent: string) {
        const deepOps = patch.filter((op) => op.path.startsWith(parent));
        expect(deepOps.map((op) => op.op)).toEqual(["replace"]);

        const level = deepOps[0].path.split("/").length;
        expect(level).toBeGreaterThan(10);
        expect(level).toBeLessThan(depth);
    }

    test("replaces an object where the stack overflows, and still diffs its sibling in detail", () => {
        const a = { deep: makeDeep(1), normal: { x: 1, y: 2 } };
        const b = { deep: makeDeep(2), normal: { x: 1, y: 3 } };

        const patch = runWithLittleStack(() => diff(a, b));
        expectReplacedPartWay(patch, "/deep");
        expect(patch).toContainEqual({ op: "replace", path: "/normal/y", value: 3 });
        expect(deepEquals(apply(a, patch), b)).toBe(true);
    });

    test("replaces an array where the stack overflows", () => {
        function makeDeepArray(leaf: Json): Json {
            let arr: Json = [leaf, "sibling"];
            for (let i = 0; i < 1000; i++) arr = [arr, i];
            return arr;
        }

        const a = makeDeepArray(1);
        const b = makeDeepArray(2);

        const patch = runWithLittleStack(() => diff(a, b));
        expectReplacedPartWay(patch, "/0");
        expect(deepEquals(apply(a, patch), b)).toBe(true);
    });

    test("patches correctly when the stack overflows near the only added key", () => {
        const nest = (leaf: Json): Json => {
            let value = leaf;
            for (let i = 0; i < 1000; i++) value = { same: { i }, next: value };
            return value;
        };
        const a = nest({ x: 1 });
        const b = nest({ x: 1, added: { i: 0 } });

        expect(deepEquals(apply(a, diff(a, b)), b)).toBe(true);
        for (const freeShare of [0.05, 0.2, 0.5]) {
            const patch = runWithLittleStack(() => diff(a, b), freeShare);
            expect(deepEquals(apply(a, patch), b)).toBe(true);
        }
    });

    test("diffs a deep structure down to the leaf when the stack is large enough", () => {
        const a = makeDeep(1);
        const b = makeDeep(2);

        const patch = diff(a, b);
        expect(patch).toHaveLength(1);
        expect(deepEquals(apply(a, patch), b)).toBe(true);
    });

    test("does not swallow a non-RangeError exception (object branch)", () => {
        const a = {
            get poison(): never {
                throw new TypeError("not a stack overflow");
            },
            b: 1,
        };
        expect(() => diff(a, { b: 1 } as never)).toThrow(TypeError);
    });

    test("does not swallow a non-RangeError exception (array branch)", () => {
        const a: unknown[] = [1, 2];
        Object.defineProperty(a, 0, {
            enumerable: true,
            configurable: true,
            get(): never {
                throw new TypeError("not a stack overflow");
            },
        });
        expect(() => diff(a as never, [9])).toThrow(TypeError);
    });

    test("does not swallow a non-RangeError exception (unchanged pre-pass)", () => {
        const a = {
            aKey: 1,
            get poison(): never {
                throw new TypeError("not a stack overflow");
            },
        };
        expect(() => diff(a, { aKey: 2, poison: 2 } as never)).toThrow(TypeError);
    });

    test("silently gives up copy-detection tracking for a subtree that overflows during the unchanged pre-pass, without crashing", () => {
        const a = {
            aKey: 1,
            get poison(): never {
                throw new RangeError("simulated stack overflow");
            },
        };
        expect(() => diff(a, { aKey: 2, poison: 2 } as never)).not.toThrow();
    });

    test("emits no patch when the subtree that overflows turns out to be equal", () => {
        const a = { deep: makeDeep(1), changed: 1 };
        const b = { deep: makeDeep(1), changed: 2 };

        const patch = runWithLittleStack(() => diff(a, b));
        expect(patch).toEqual([{ op: "replace", path: "/changed", value: 2 }]);
    });
});

describe("diff - object key handling", () => {
    test("skips a key present in both old and new during the added-keys pass (already handled by the removed-keys pass)", () => {
        const patch = diff({ a: 1, b: 2 }, { a: 1, c: 3 });
        expect(patch).toEqual(
            expect.arrayContaining([
                { op: "remove", path: "/b" },
                { op: "add", path: "/c", value: 3 },
            ]),
        );
    });

    test("emits a copy when an added key's value matches an unchanged value elsewhere", () => {
        const a = { x: { shared: 1 } };
        const b = { x: { shared: 1 }, y: { shared: 1 } };
        const patch = diff(a, b);
        expect(patch).toEqual([{ op: "copy", path: "/y", from: "/x" }]);
        expect(apply(a, patch)).toEqual(b);
    });

    test("emits a move when a removed key's value (same reference) reappears under a different key", () => {
        const shared = { x: 1 };
        const a = { first: shared };
        const b = { second: shared };
        const patch = diff(a, b);
        expect(patch).toEqual([{ op: "move", from: "/first", path: "/second" }]);
        expect(apply(a, patch)).toEqual(b);
    });

    describe("a removed object or array that reappears under a different key", () => {
        const byId = (value: Json) => hash((value as { id?: number } | null)?.id ?? value);

        test("is moved when its content is equal", () => {
            const patch = diff({ a: { x: 1, y: [2] }, b: [3] }, { c: [3], d: { y: [2], x: 1 } });
            expect(patch).toEqual([
                { op: "move", from: "/b", path: "/c" },
                { op: "move", from: "/a", path: "/d" },
            ]);
        });

        test("is moved in long patches too, each one once", () => {
            const from = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`old${i}`, { id: i % 50 }]));
            const to = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`new${i}`, { id: i % 50 }]));
            const patch = diff(from, to);
            expect(patch.filter(({ op }) => op === "move")).toHaveLength(200);
            expect(patch).toHaveLength(201);
            expect(apply(from, patch)).toEqual(to);
        });

        test("is moved after a simple value was, in a long patch", () => {
            const from = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`old${i}`, i % 2 ? i % 6 : { i }]));
            const to = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`new${i}`, i % 2 ? i % 6 : { i }]));
            const patch = diff(from, { first: 1, ...to });
            expect(patch.filter(({ op }) => op === "move")).toHaveLength(40);
            expect(patch).toHaveLength(41);
            expect(apply(from, patch)).toEqual({ first: 1, ...to });
        });

        test("does not hash removed objects when only simple values are added", () => {
            const from = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`old${i}`, { i }]));
            const hashed: Json[] = [];
            const spy = (value: Json) => {
                hashed.push(value);
                return hash(value);
            };
            diff(from, { a: 1, b: "x" }, { hash: spy });
            expect(hashed.filter((value) => typeof value === "object")).toEqual([]);
        });

        test.each<[string, (i: number) => Json]>([
            ["their first member", (i) => ({ id: i, tags: ["a"] })],
            ["a later member", (i) => ({ type: "row", kind: "x", id: i })],
            ["a nested member", (i) => ({ at: { x: i }, size: [1] })],
            ["an element", (i) => [i, "a"]],
            ["a member that only repeats late", (i) => ({ a: Math.min(i, 38), b: [i] })],
            ["a member that some do not have", (i): Json => (i % 2 ? { id: i } : { name: `${i}` })],
            ["nothing but members without a number or text", (i) => ({ a: i % 2 === 0, b: [i % 3 === 0, null] })],
        ])("is found in long patches when values differ in %s", (_, create) => {
            const from = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`old${i}`, create(i)]));
            const to = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`new${i}`, create(39 - i)]));
            const patch = diff(from, to);
            expect(patch.map(({ op }) => op)).toEqual(Array.from({ length: 40 }, () => "move"));
            expect(apply(from, patch)).toEqual(to);
        });

        test("is not moved when only its hash is equal", () => {
            expect(hash("b6")).toBe(hash("dp"));
            expect(diff({ a: ["b6"] }, { b: ["dp"] }).map(({ op }) => op)).toEqual(["remove", "add"]);
            const from = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`old${i}`, ["b6", i]]));
            const to = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`new${i}`, ["dp", i]]));
            const patch = diff(from, to);
            expect(patch.some(({ op }) => op === "move")).toBe(false);
            expect(apply(from, patch)).toEqual(to);
        });

        test.each([1, 20])("is moved and then edited when a custom hash matches it (%i keys)", (count) => {
            const create = (prefix: string, name: string) =>
                Object.fromEntries(Array.from({ length: count }, (_, id) => [`${prefix}${id}`, { id, name }]));
            const [from, to] = [create("old", "Ann"), create("new", "Bob")];
            const patch = diff(from, to, { hash: byId });
            expect(patch.slice(0, 2)).toEqual([
                { op: "move", from: "/old0", path: "/new0" },
                { op: "replace", path: "/new0/name", value: "Bob" },
            ]);
            expect(patch).toHaveLength(count * 2);
            expect(apply(from, patch)).toEqual(to);
        });
    });

    describe("an added value that was removed and is also unchanged elsewhere", () => {
        const shared = () => ({ x: 1 });
        const byId = (value: Json) => hash((value as { id?: number } | null)?.id ?? value);
        const filler = (prefix: string, count: number) =>
            Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}${i}`, `${prefix}${i}`]));

        test.each([0, 20])("is moved once and then copied (%i other removed keys)", (count) => {
            const from = { ...filler("old", count), a: shared(), k: shared() };
            const to = { k: shared(), b: shared(), c: shared(), d: shared() };
            const patch = diff(from, to);
            expect(patch.filter(({ op }) => op !== "remove")).toEqual([
                { op: "move", from: "/a", path: "/b" },
                { op: "copy", from: "/k", path: "/c" },
                { op: "copy", from: "/k", path: "/d" },
            ]);
            expect(patch).toHaveLength(count + 3);
            expect(apply(from, patch)).toEqual(to);
        });

        test("is moved when it is a simple value", () => {
            expect(diff({ a: 1, k: 1 }, { b: 1, k: 1 })).toEqual([{ op: "move", from: "/a", path: "/b" }]);
        });

        test.each([0, 20])("is copied when the removal can't wait (%i other removed keys)", (count) => {
            const from: Json = { ...filler("old", count), l: [{ v: shared() }, { q: 1 }], k: shared() };
            const to: Json = { l: [{ q: 1 }, {}], k: shared(), n: shared() };
            const patch = diff(from, to);
            expect(patch).toContainEqual({ op: "copy", from: "/k", path: "/n" });
            expect(patch.some(({ op }) => op === "move")).toBe(false);
            expect(apply(from, patch)).toEqual(to);
        });

        test.each([0, 20])(
            "is copied when a custom hash also matches a different one (%i other removed keys)",
            (count) => {
                const from = { ...filler("old", count), a: { id: 1, name: "Ann" }, k: { id: 1, name: "Bob" } };
                const to = { k: { id: 1, name: "Bob" }, b: { id: 1, name: "Bob" } };
                const patch = diff(from, to, { hash: byId });
                expect(patch.filter(({ op }) => op !== "remove")).toEqual([{ op: "copy", from: "/k", path: "/b" }]);
                expect(apply(from, patch)).toEqual(to);
            },
        );

        test("is moved and edited when a custom hash finds no equal one", () => {
            const from = { a: { id: 1, name: "Ann" }, k: { id: 1, name: "Bob" } };
            const to = { k: { id: 1, name: "Bob" }, b: { id: 1, name: "Eve" } };
            expect(diff(from, to, { hash: byId })).toEqual([
                { op: "move", from: "/a", path: "/b" },
                { op: "replace", path: "/b/name", value: "Eve" },
            ]);
        });

        test("keeps the first unchanged value as the source, however many moves come before", () => {
            const from = { list: [shared(), 0], k: shared(), a: 1, z: { a: 2 } };
            const to = { list: [shared(), 1], k: shared(), b: 1, z: { b: 2 }, n: shared() };
            expect(diff(from, to)).toContainEqual({ op: "copy", from: "/k", path: "/n" });
        });
    });

    test("short-circuits nested empty arrays (both old and new empty at a nested path)", () => {
        const a = { arr: [] as Json[], y: 1 };
        const b = { arr: [] as Json[], y: 2 };
        const patch = diff(a, b);
        expect(patch).toEqual([{ op: "replace", path: "/y", value: 2 }]);
        expect(apply(a, patch)).toEqual(b);
    });
});

describe("diff - array copy detection", () => {
    test("emits a copy sourced from another pending patch entry's hash, not just an unchanged element", () => {
        const a = [1, 2];
        const b = [1, 5, 2, 5];
        expect(diff(a, b)).toEqual([
            { op: "add", path: "/1", value: 5 },
            { op: "copy", from: "/1", path: "/3" },
        ]);
    });
});

describe("diff - array index bookkeeping (transformIndex)", () => {
    test("does not shift an element's index for an earlier remove that's at or after it (no shift needed)", () => {
        const a = [1, 0];
        const b = [3, 2, 1];
        const patch = diff(a, b);
        expect(apply(a, patch)).toEqual(b);
    });
});

describe("diff - array position tracking", () => {
    test("every reordering, with or without removals, applies back to the new array", () => {
        const oldJson = [0, 1, 2, 3, 4, 5];
        const visit = (picked: number[]) => {
            expect(apply(oldJson, diff(oldJson, picked))).toEqual(picked);
            for (const value of oldJson) if (!picked.includes(value)) visit([...picked, value]);
        };
        visit([]);
    });

    test("elements handled in order first, then out of order", () => {
        const oldJson = Array.from({ length: 300 }, (_, i) => i);
        const newJson = [...oldJson.slice(0, 100), -1, ...oldJson.slice(150).reverse(), ...oldJson.slice(100, 140)];
        expect(apply(oldJson, diff(oldJson, newJson))).toEqual(newJson);
    });
});

describe("diff - array positions around the replay limit", () => {
    test.each([31, 32, 33, 34, 35, 100])("moves and removes the right elements of %i reversed ones", (count) => {
        const oldJson = Array.from({ length: count }, (_, i) => i);
        const newJson = oldJson.filter((value) => value % 5 !== 0).reverse();
        const moved = [...newJson.slice(3), -1, ...newJson.slice(0, 3)];

        expect(apply(oldJson, diff(oldJson, newJson))).toEqual(newJson);
        expect(apply(oldJson, diff(oldJson, moved))).toEqual(moved);
        expect(diff(oldJson, oldJson.toReversed())).toEqual(
            oldJson.slice(1).map((_, i) => ({ op: "move" as const, from: `/${count - 1}`, path: `/${i}` })),
        );
    });
});

describe("diff - copies inside an array", () => {
    test("copies from the first equal element", () => {
        expect(diff(["kept"], ["kept", 0, 1, "kept", "kept", 0])).toEqual([
            { op: "add", path: "/1", value: 0 },
            { op: "add", path: "/2", value: 1 },
            { op: "copy", from: "/0", path: "/3" },
            { op: "copy", from: "/0", path: "/4" },
            { op: "copy", from: "/1", path: "/5" },
        ]);
    });

    test("adds an element instead of copying a different one that shares its hash", () => {
        const [a, b] = [
            { x: 21, y: 1695 },
            { x: 52, y: 1556 },
        ];
        expect(hash(a)).toBe(hash(b));
        expect(diff([a, 0], [a, 0, 1, a, b, b])).not.toContainEqual({ op: "copy", from: "/0", path: "/4" });
    });
});

describe("diff - array move with a real hash collision", () => {
    const collisionA = { a: 10, b: 288 };
    const collisionB = { a: 49, b: 425 };

    test("diffs the two values in place instead of trusting the collided hash match, when they land at the same index", () => {
        const a = [collisionA];
        const b = [collisionB];
        expect(hash(collisionA)).toBe(hash(collisionB));

        const patch = diff(a, b);
        expect(apply(a, patch)).toEqual(b);
        expect(patch.length).toBeGreaterThan(0);
    });
});

describe("diff - array patches are as short as possible", () => {
    const rows = (n: number) => Array.from({ length: n }, (_, id) => ({ id, name: `user ${id}` }));
    const moved = <T>(array: T[], from: number, to: number) => array.toSpliced(from, 1).toSpliced(to, 0, array[from]);

    function* arraysUpTo(length: number, values: Json[]): Generator<Json[]> {
        yield [];
        if (length === 0) return;
        for (const rest of arraysUpTo(length - 1, values)) for (const value of values) yield [value, ...rest];
    }

    test.each([
        [0, 19],
        [19, 0],
        [3, 12],
        [12, 3],
        [7, 8],
    ])("moving one element from %i to %i is one operation", (from, to) => {
        const a = rows(20);
        const patch = diff(a, moved(a, from, to));
        expect(patch).toHaveLength(1);
        expect(patch[0].op).toBe("move");
        expect(apply(a, patch)).toEqual(moved(a, from, to));
    });

    test("swapping two elements is two moves", () => {
        const a = rows(20);
        const b = a.with(2, a[15]).with(15, a[2]);
        const patch = diff(a, b);
        expect(patch.map((op) => op.op)).toEqual(["move", "move"]);
        expect(apply(a, patch)).toEqual(b);
    });

    test.each([2, 5, 10])("removing %i scattered elements takes one operation each", (count) => {
        const a = rows(50);
        const b = a.filter(({ id }) => id % 5 !== 1 || id >= count * 5);
        expect(diff(a, b)).toEqual(
            Array.from({ length: count }, (_, i): Maxi.Op => ({ op: "remove", path: `/${1 + i * 4}` })),
        );
    });

    test.each([
        ["comments", (i: number): Json => ({ id: `c${i}`, text: `text c${i}`, likes: 3, replies: [] })],
        ["points", (i: number): Json => ({ x: i % 15, y: Math.floor(i / 15) })],
        [
            "flags",
            (i: number): Json => Object.fromEntries([..."abcdefgh"].map((key, bit) => [key, (i >> bit) % 2 === 1])),
        ],
    ])("does not mix up similar small objects: %s", (_name, element) => {
        const a = Array.from({ length: 200 }, (_, i) => element(i));
        expect(new Set(a.map((value) => hash(value))).size).toBe(a.length);
        expect(
            diff(
                a,
                a.filter((_, i) => i % 40 !== 7),
            ),
        ).toEqual([7, 46, 85, 124, 163].map((index) => ({ op: "remove", path: `/${index}` })));
    });

    test("combines moves, removals, additions and edits", () => {
        const a = rows(10);
        const b = moved(a, 0, 8).filter(({ id }) => id !== 4);
        b[2] = { ...b[2], name: "edited" };
        b.push({ id: 10, name: "added" });
        const patch = diff(a, b);
        expect(patch.map((op) => op.op).sort()).toEqual(["add", "move", "remove", "replace"]);
        expect(apply(a, patch)).toEqual(b);
    });

    test.for([
        ["different hashes", {}],
        ["one hash for everything", { hash: () => 1 }],
        ["two hashes for three values", { hash: (val: Json) => (val === "a" ? 1 : 2) }],
    ] as [string, DiffOptions][])("round-trips every pair of short arrays, with %s", ([, options]) => {
        const arrays = [...arraysUpTo(4, ["a", "b", "c"])];

        for (const a of arrays) {
            for (const b of arrays) {
                const patch = diff(a, b, options);
                if (!deepEquals(apply(a, patch), b)) throw new Error(`${JSON.stringify([a, b])} does not round-trip`);
            }
        }
    });

    test("reorders every permutation with the fewest moves", () => {
        const permutations = (values: number[]): number[][] =>
            values.length === 0
                ? [[]]
                : values.flatMap((value, i) => permutations(values.toSpliced(i, 1)).map((rest) => [value, ...rest]));
        const longestIncreasing = (values: number[]) => {
            const lengths = values.map(() => 1);
            values.forEach((value, i) => {
                for (let j = 0; j < i; j++) if (values[j] < value) lengths[i] = Math.max(lengths[i], lengths[j] + 1);
            });
            return Math.max(...lengths);
        };

        const a = [0, 1, 2, 3, 4, 5];
        for (const b of permutations(a)) {
            const patch = diff(a, b);
            if (!deepEquals(apply(a, patch), b)) throw new Error(`${b} does not round-trip`);
            if (patch.length !== a.length - longestIncreasing(b)) throw new Error(`${b} takes ${patch.length} moves`);
        }
    });
});

describe("diff - corrections next to merged operations", () => {
    const byId = (val: Json) =>
        val !== null && typeof val === "object" && !Array.isArray(val) && "id" in val ? hash(val.id) : hash(val);

    test("different small objects can share a hash", () => {
        expect(hash({ x: 21, y: 1695 })).toBe(hash({ x: 52, y: 1556 }));
        expect(hash({ w: 18, h: 1912 })).toBe(hash({ w: 22, h: 1708 }));
    });

    test.for([
        [
            [
                { w: 18, h: 1912 },
                { w: 18, h: 1912 },
                { w: 800, h: 600 },
                { w: 800, h: 600 },
            ],
            [
                { w: 800, h: 600 },
                { w: 800, h: 600 },
                { w: 22, h: 1708 },
                { w: 800, h: 600 },
            ],
        ],
        [
            [
                { x: 21, y: 1695 },
                { x: 1, y: 3 },
                { x: 3, y: 2 },
            ],
            [
                { x: 2, y: 0 },
                { x: 3, y: 2 },
                { x: 52, y: 1556 },
                { x: 0, y: 0 },
            ],
        ],
    ] as [Json, Json][])("round-trips objects that share a hash: %j -> %j", ([a, b]) => {
        expect(apply(a, diff(a, b))).toEqual(b);
    });

    test("round-trips elements matched by id when their content changed", () => {
        const a = {
            a: [
                { id: 2, n: 0 },
                { id: 0, n: 2 },
                { id: 3, n: 0 },
            ],
            b: { id: 2, n: 1 },
        };
        const b = {
            a: [
                { id: 1, n: 0 },
                { id: 3, n: 0 },
                { id: 2, n: 1 },
                { id: 3, n: 1 },
            ],
            b: { id: 2, n: 1 },
        };
        expect(apply(a, diff(a, b, { hash: byId }))).toEqual(b);
    });
});

describe("diff - custom hash option", () => {
    function byId(val: Json): number {
        if (val !== null && typeof val === "object" && !Array.isArray(val) && "id" in val) {
            return hash(val.id);
        }
        return hash(val);
    }

    const customHashA = [
        { id: 1, name: "a" },
        { id: 2, name: "b" },
        { id: 3, name: "c" },
        { id: 4, name: "d" },
    ];
    const customHashB = [
        { id: 4, name: "d" },
        { id: 3, name: "c" },
        { id: 1, name: "a-changed" },
    ];

    test("matches a reordered+modified array element by id instead of remove+add", () => {
        const patch = diff(customHashA, customHashB, { hash: byId });
        expect(apply(customHashA, patch)).toEqual(customHashB);

        expect(patch.some((op) => op.op === "remove" && "value" in op && (op.value as { id: number }).id === 1)).toBe(
            false,
        );
        expect(patch.some((op) => op.op === "replace" && op.path.endsWith("/name"))).toBe(true);
    });

    test("falls back to remove+add for the default structural hash on the same input (control case)", () => {
        const patch = diff(customHashA, customHashB);
        expect(apply(customHashA, patch)).toEqual(customHashB);
        expect(patch.some((op) => op.op === "add")).toBe(true);
        expect(patch.some((op) => op.op === "replace" && op.path.endsWith("/name"))).toBe(false);
    });

    test("uses the custom hash for object-key copy detection too, not just arrays", () => {
        const a = { primary: { id: 1, name: "a" } };
        const b = { primary: { id: 1, name: "a" }, secondary: { id: 1, name: "a-ish" } };

        const patch = diff(a, b, { hash: byId });
        expect(apply(a, patch)).toEqual(b);
        const copyOp = patch.find((op) => op.op === "copy");
        expect(copyOp).toBeDefined();
    });

    test("corrects a differing array-element copy match instead of keeping the source's stale content", () => {
        const arrA = [{ id: 1, name: "a" }];
        const arrB = [
            { id: 1, name: "a" },
            { id: 1, name: "a-copy" },
        ];

        const patch = diff(arrA, arrB, { hash: byId });
        expect(apply(arrA, patch)).toEqual(arrB);
        expect(patch.some((op) => op.op === "copy")).toBe(true);
        expect(patch.some((op) => op.op === "replace" && op.path.endsWith("/name"))).toBe(true);
    });

    test("corrects a differing array-element move to a genuinely different index (not just the same-index case)", () => {
        const idArrA = [
            { id: 2, v: 0 },
            { id: 3, v: 1 },
            { id: 3, v: 2 },
            { id: 2, v: 3 },
            { id: 1, v: 4 },
        ];
        const idArrB = [
            { id: 3, v: 1000 },
            { id: 2, v: 1001 },
        ];

        const patch = diff(idArrA, idArrB, { hash: byId });
        expect(apply(idArrA, patch)).toEqual(idArrB);
        expect(patch.some((op) => op.op === "move")).toBe(true);
        expect(patch.some((op) => op.op === "replace" && op.path.endsWith("/v"))).toBe(true);
    });

    test("still round-trips correctly for arrays mixing id-bearing and plain values", () => {
        const a = [{ id: 1, name: "a" }, "plain", 42];
        const b = [42, { id: 1, name: "a-changed" }, "plain", "new"];

        const patch = diff(a, b, { hash: byId });
        expect(apply(a, patch)).toEqual(b);
    });

    test("handles duplicate ids gracefully (diffs them against each other rather than crashing)", () => {
        const a = [
            { id: 1, name: "a" },
            { id: 1, name: "b" },
        ];
        const b = [
            { id: 1, name: "a-changed" },
            { id: 1, name: "b-changed" },
        ];

        const patch = diff(a, b, { hash: byId });
        expect(apply(a, patch)).toEqual(b);
    });

    test("produces the default result when no hash option is given", () => {
        const a = [1, 2, 3];
        const b = [3, 2, 1];
        expect(diff(a, b, {})).toEqual(diff(a, b));
        expect(diff(a, b, { hash: undefined })).toEqual(diff(a, b));
    });
});

describe("readonly support", () => {
    test("diffs two deeply-frozen documents without throwing", () => {
        const a = deepFreeze<Json>({ foo: "bar", nested: { list: [1, 2, 3] } });
        const b = deepFreeze<Json>({ foo: "baz", nested: { list: [1, 2, 3, 4] } });
        expect(diff(a, b)).toEqual([
            { op: "add", path: "/nested/list/3", value: 4 },
            { op: "replace", path: "/foo", value: "baz" },
        ]);
    });

    test("diffing a frozen document produces a patch applicable to it", () => {
        const a = deepFreeze<Json>({ a: 1, b: [1, 2, { c: 3 }] });
        const b = { a: 1, b: [1, 2, { c: 4 }], d: "new" };
        expect(apply(a, diff(a, b))).toEqual(b);
    });

    test("accepts a frozen old document against a mutable new document, and vice versa", () => {
        const a = deepFreeze<Json>({ a: 1 });
        const b = { a: 2 };
        expect(diff(a, b)).toEqual([{ op: "replace", path: "/a", value: 2 }]);
        expect(diff(b, a)).toEqual([{ op: "replace", path: "/a", value: 1 }]);
    });

    test("still accepts ordinary mutable documents", () => {
        const a = { a: 1 };
        const b = { a: 2 };
        expect(diff(a, b)).toEqual([{ op: "replace", path: "/a", value: 2 }]);
    });

    test("an add/replace op's value is always a fresh mutable copy, even from a frozen input", () => {
        const a = {};
        const b = deepFreeze<Json>({ child: { x: 1 } });

        const patch = diff(a, b);
        expect(patch).toEqual([{ op: "add", path: "/child", value: { x: 1 } }]);

        const addOp = patch[0];
        if (addOp.op !== "add") throw new Error("expected an add op");
        expect(addOp.value).not.toBe((b as { child: { x: number } }).child);
        expect(() => {
            (addOp.value as { x: number }).x = 2;
        }).not.toThrow();
        expect(addOp.value).toEqual({ x: 2 });

        expect(b).toEqual({ child: { x: 1 } });
    });
});

describe("unchanged values", () => {
    test("does not look inside a value that is the same reference on both sides", () => {
        const untouchable = new Proxy<JsonObject>(
            {},
            {
                ownKeys() {
                    throw new Error("looked inside a shared value");
                },
            },
        );
        expect(diff(untouchable, untouchable)).toEqual([]);
        expect(diff({ shared: untouchable, a: 1 }, { shared: untouchable, a: 2 })).toEqual([
            { op: "replace", path: "/a", value: 2 },
        ]);
    });

    test("only hashes unchanged values once an added key needs a copy source", () => {
        const hashed: Json[] = [];
        const options = {
            hash: (val: Json) => {
                hashed.push(val);
                return hash(val);
            },
        };

        diff({ a: 1, b: { c: 1 }, d: 1 }, { a: 2, b: { c: 1 } }, options);
        expect(hashed).toEqual([]);

        const patch = diff({ a: 1, b: { c: 1 } }, { a: 2, b: { c: 1 }, d: { c: 1 } }, options);
        expect(patch).toEqual([
            { op: "replace", path: "/a", value: 2 },
            { op: "copy", from: "/b", path: "/d" },
        ]);
        expect(hashed).toEqual([{ c: 1 }, { c: 1 }]);
    });

    test("prefers a copy source outside an array, even when the array was diffed first", () => {
        const x = { id: "x" };
        const patch = diff({ source: x, list: [x, 1] }, { source: x, list: [x, 2], added: x });
        expect(patch).toEqual([
            { op: "replace", path: "/list/1", value: 2 },
            { op: "copy", from: "/source", path: "/added" },
        ]);
    });

    test("still copies from an array element when nothing else matches", () => {
        const x = { id: "x" };
        expect(diff({ list: [x, 1] }, { list: [x, 2], added: x })).toEqual([
            { op: "replace", path: "/list/1", value: 2 },
            { op: "copy", from: "/list/0", path: "/added" },
        ]);
    });
});

describe("many added keys", () => {
    const added = (n: number, value: (i: number) => Json) =>
        Object.fromEntries(Array.from({ length: n }, (_, i) => [`n${i}`, value(i)]));

    test.each([63, 64, 65, 200])("copies from the first unchanged path with %i added keys", (n) => {
        const base = { a: "x", b: "y", c: "x", d: "y" };
        const patch = diff(base, { ...base, ...added(n, (i) => (i % 2 ? "y" : "x")) });
        expect(patch).toEqual(
            Array.from({ length: n }, (_, i) => ({ op: "copy", path: `/n${i}`, from: i % 2 ? "/b" : "/a" })),
        );
    });

    test("finds values that became unchanged after the index was built", () => {
        const a = { k: 1, m: {}, l: ["p", "q"], z: {} };
        const b = { k: 1, m: { late: "q" }, l: ["p", "q", "r"], z: added(100, () => 1) };
        const patch = diff(a, b);
        expect(patch.filter((op) => op.op === "copy")).toHaveLength(101);
        expect(patch).toContainEqual({ op: "copy", path: "/m/late", from: "/l/1" });
        expect(apply(a, patch)).toEqual(b);
    });

    test.each([
        ["further apart than 32 bits", 2 ** 32],
        ["fractions", 1 / 64],
    ])("a custom hash can return numbers that are %s", (_, step) => {
        const hashId = (value: Json) => (value as { id: number }).id;
        const users = Array.from({ length: 100 }, (_, i) => ({ id: i * step, name: `user ${i}` }));
        expect(diff(users, [...users.slice(1), users[0]], { hash: hashId })).toEqual([
            { op: "move", from: "/0", path: "/99" },
        ]);
    });

    test("a custom hash returning NaN never matches", () => {
        const patch = diff({ a: 1 }, { a: 1, ...added(100, () => 1) }, { hash: () => Number.NaN });
        expect(patch.every((op) => op.op === "add")).toBe(true);
    });

    test("compares removed values with ===", () => {
        expect(diff({ a: Number.NaN }, { b: Number.NaN })).toEqual([
            { op: "remove", path: "/a" },
            { op: "add", path: "/b", value: Number.NaN },
        ]);
        expect(diff({ a: -0 }, { b: 0 })).toEqual([{ op: "move", from: "/a", path: "/b" }]);
    });

    test("moves each removed value once, in patch order", () => {
        expect(diff({ a: 1, b: 1 }, { c: 1, d: 1, e: 1 })).toEqual([
            { op: "move", from: "/b", path: "/c" },
            { op: "move", from: "/a", path: "/d" },
            { op: "add", path: "/e", value: 1 },
        ]);
    });

    test.each([0, 20])("moves a removed value that an earlier operation also sets (%i other keys)", (count) => {
        const others = Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, i + 10]));
        const patch = diff({ a: 1, ...others, b: 2 }, { b: 1, c: 1 });
        expect(patch[0]).toEqual({ op: "replace", path: "/b", value: 1 });
        expect(patch[patch.length - 1]).toEqual({ op: "move", from: "/a", path: "/c" });
        expect(patch).toHaveLength(count + 2);
    });

    const removed = (n: number, value: (i: number) => Json) =>
        Object.fromEntries(Array.from({ length: n }, (_, i) => [`o${i}`, value(i)]));

    test.each([31, 32, 33, 200])("moves the values of %i renamed keys", (n) => {
        const patch = diff(
            removed(n, (i) => i),
            added(n, (i) => i),
        );
        expect(patch).toEqual(Array.from({ length: n }, (_, i) => ({ op: "move", from: `/o${i}`, path: `/n${i}` })));
    });

    test("moves each of many equal removed values once, in patch order", () => {
        const patch = diff(
            removed(100, () => true),
            added(101, () => true),
        );
        expect(patch).toEqual([
            ...Array.from({ length: 100 }, (_, i): Maxi.Op => ({ op: "move", from: `/o${99 - i}`, path: `/n${i}` })),
            { op: "add", path: "/n100", value: true },
        ]);
    });

    test("compares many removed values with ===", () => {
        const patch = diff(
            removed(50, () => Number.NaN),
            added(50, () => Number.NaN),
        );
        expect(patch.filter(({ op }) => op === "move")).toEqual([]);
    });

    test("does not delay a removal past a copy of its parent, in a long patch", () => {
        const a = { list: [removed(50, (i) => i)] };
        const b = { list: [{}, {}], ...added(50, (i) => i) };
        const patch = diff(a, b);
        expect(patch.filter(({ op }) => op === "move")).toEqual([]);
        expect(apply(a, patch)).toEqual(b);
    });

    test.each([
        ["before", "after"],
        ["after", "before"],
    ])("checks each removal against the operations after it, when the one %s is added first", (...order) => {
        const a = { 0: "x", k: { ...removed(40, (i) => i), after: "after", child: {}, before: "before" } };
        const b = {
            0: "x",
            k: { child: { copied: "x" }, ...Object.fromEntries(order.map((key) => [`${key}2`, key])) },
        };
        const patch = diff(a, b);
        expect(patch).toContainEqual({ op: "copy", from: "/0", path: "/k/child/copied" });
        expect(patch.filter(({ op }) => op === "move")).toEqual([{ op: "move", from: "/k/after", path: "/k/after2" }]);
        expect(apply(a, patch)).toEqual(b);
    });

    test("moves many values between objects", () => {
        const values = removed(50, (i) => i);
        const patch = diff({ to: {}, from: values }, { to: values, from: {} });
        expect(patch).toEqual(
            Array.from({ length: 50 }, (_, i) => ({ op: "move", from: `/from/o${i}`, path: `/to/o${i}` })),
        );
    });
});

describe("few changes in an array", () => {
    const rows = (n: number) => Array.from({ length: n }, (_, id) => ({ id, name: `user ${id}`, n: { x: id } }));

    test.each([
        [1, 1],
        [8, 1],
        [20, 1],
        [2, 5],
        [7, 5],
        [8, 5],
        [9, 5],
    ])("%i edited elements, %i apart, are each diffed in place", (count, distance) => {
        const a = rows(50);
        const isEdited = (id: number) => id % distance === 0 && id < count * distance;
        const b = a.map((row) => (isEdited(row.id) ? { ...row, name: "new" } : row));
        const expected = a
            .filter(({ id }) => isEdited(id))
            .map(({ id }): Maxi.Op => ({ op: "replace", path: `/${id}/name`, value: "new" }));
        expect(diff(a, b)).toEqual(expected);
        expect(diff(a, structuredClone(b))).toEqual(expected);
    });

    test.each([0, 10, 19])("adds and removes a single element at %i", (index) => {
        const all = rows(20);
        const without = all.filter((row) => row.id !== index);
        expect(diff(all, without)).toEqual([{ op: "remove", path: `/${index}` }]);
        expect(diff(without, all)).toEqual([{ op: "add", path: `/${index}`, value: all[index] }]);
    });

    test("replaces primitives", () => {
        expect(diff([1, "a", null, {}], [1, "b", 0, {}])).toEqual([
            { op: "replace", path: "/1", value: "b" },
            { op: "replace", path: "/2", value: 0 },
        ]);
    });

    test("still copies an added element that equals another one", () => {
        const [x, y, z] = rows(3);
        expect(diff([x, y, z], [x, y, z, x])).toEqual([{ op: "copy", from: "/0", path: "/3" }]);
    });

    test("still moves swapped elements", () => {
        const [x, y, z] = rows(3);
        const patch = diff([x, y, z], [z, y, x]);
        expect(patch.every((op) => op.op === "move")).toBe(true);
        expect(apply([x, y, z], patch)).toEqual([z, y, x]);
    });

    test("an earlier element does not hide a move inside a later one", () => {
        expect(diff([[], { x: 0, y: 1 }], [1, { id: 1 }])).toEqual([
            { op: "replace", path: "/0", value: 1 },
            { op: "remove", path: "/1/x" },
            { op: "move", from: "/1/y", path: "/1/id" },
        ]);
    });

    test("an added key can copy from the unchanged elements, but not from an edited one", () => {
        const [x, y, z] = rows(3);
        const edited = { ...y, name: "new" };
        expect(diff({ list: [x, y, z], k: {} }, { list: [x, edited, z], k: { z, edited } })).toEqual([
            { op: "add", path: "/k/z", value: z },
            { op: "add", path: "/k/edited", value: edited },
            { op: "replace", path: "/list/1/name", value: "new" },
        ]);
        expect(diff({ k: {}, list: [x, y, z] }, { k: { z, edited }, list: [x, edited, z] })).toEqual([
            { op: "replace", path: "/list/1/name", value: "new" },
            { op: "copy", path: "/k/z", from: "/list/2" },
            { op: "add", path: "/k/edited", value: edited },
        ]);
    });

    test("does not mix up different elements that share a hash", () => {
        const a = [
            { x: 21, y: 1695 },
            { x: 52, y: 1556 },
            { x: 3, y: 0 },
        ];
        expect(hash(a[0])).toBe(hash(a[1]));
        expect(diff(a, [a[0], { x: 52, y: 5 }, a[2]])).toEqual([{ op: "replace", path: "/1/y", value: 5 }]);
        expect(diff(a, a.slice(1))).toEqual([{ op: "remove", path: "/0" }]);
    });

    test("leaves matching to a custom hash", () => {
        const [x, y, z] = rows(3);
        const seen: Json[] = [];
        const byId = (val: Json) => {
            seen.push(val);
            return hash((val as { id: number }).id);
        };
        diff([x, y, z], [x, { ...y, name: "new" }, z], { hash: byId });
        expect(seen).toContain(x);
    });
});

describe("hashing only the changed part of an array", () => {
    const row = (id: number) => ({ id, name: `user ${id}`, n: { x: id } });
    const rows = Array.from({ length: 40 }, (_, id) => row(id));
    const remove = (from: number, count: number, list: Json[]) => list.toSpliced(from, count);
    const patchFor = (a: Json[], b: Json[], options?: DiffOptions) => {
        deepFreeze(a);
        deepFreeze(b);
        const patch = diff(a, b, options);
        expect(apply(a, patch)).toEqual(b);
        expect(apply(a, diff(a, structuredClone(b), options))).toEqual(b);
        return patch;
    };

    test("keeps elements aligned after scattered insertions and removals", () => {
        const changed = remove(30, 1, rows.toSpliced(20, 0, row(100), row(101)).toSpliced(5, 2));
        expect(patchFor(rows, changed)).toEqual([
            { op: "remove", path: "/5" },
            { op: "remove", path: "/5" },
            { op: "add", path: "/18", value: row(100) },
            { op: "add", path: "/19", value: row(101) },
            { op: "remove", path: "/30" },
        ]);
    });

    test.each([3, 4, 5, 12])("finds two separate blocks of %i added or removed elements", (count) => {
        const block = Array.from({ length: count }, (_, i) => row(100 + i));
        const added = rows.toSpliced(25, 0, ...block);
        expect(patchFor(rows, remove(3, count, added)).map(({ op }) => op)).toEqual([
            ...block.map(() => "remove" as const),
            ...block.map(() => "add" as const),
        ]);
        expect(patchFor(rows, remove(3, count, remove(25, count, rows)))).toHaveLength(2 * count);
    });

    test.each([4, 5, 8, 9, 10])("replaces all of %i elements in place", (count) => {
        const a = rows.slice(0, count);
        const patch = patchFor(
            a,
            a.map((value) => ({ ...value, name: "new" })),
        );
        expect(patch).toEqual(a.map((_, i) => ({ op: "replace", path: `/${i}/name`, value: "new" })));
    });

    test("gives up aligning when nothing lines up, and still finds the end", () => {
        const others = Array.from({ length: 20 }, (_, i) => row(100 + i));
        expect(patchFor(rows, [...others, ...rows])).toHaveLength(20);
        expect(patchFor(rows.slice(0, 20), others)).toHaveLength(60);
    });

    test.each([1, 7, 8, 9, 20])("copies an element equal to an aligned one among %i added ones", (count) => {
        const added = Array.from({ length: count }, (_, i) => (i === count - 1 ? rows[2] : row(100 + i)));
        const patch = patchFor(rows, [...rows, ...added]);
        expect(patch.at(-1)).toEqual({ op: "copy", from: "/2", path: `/${39 + count}` });
        expect(patch.slice(0, -1).every(({ op }) => op === "add")).toBe(true);
    });

    test.each([1, 7, 8, 9])("moves an element that is also removed, next to %i edits", (count) => {
        const edited = rows.map((value) =>
            value.id >= 10 && value.id < 10 + count ? { ...value, name: "new" } : value,
        );
        const patch = patchFor(rows, [...edited.slice(1), rows[0]]);
        expect(patch.filter(({ op }) => op === "move")).toHaveLength(1);
        expect(patch).toHaveLength(1 + count);
    });

    test("copies a repeated element, whichever of the two lines up", () => {
        const [a, b, c, d] = rows;
        expect(patchFor([a, b, c], [a, a, b])).toEqual([
            { op: "copy", from: "/0", path: "/1" },
            { op: "remove", path: "/3" },
        ]);
        expect(patchFor([a, b], [d, a, b, b])).toEqual([
            { op: "add", path: "/0", value: d },
            { op: "copy", from: "/2", path: "/3" },
        ]);
    });

    test("one element between two changes is not enough to keep it in place", () => {
        expect(patchFor([null, 1, 2, null, 3, 4, 5], [2, null, 3, 4, 5, null, 1])).toEqual([
            { op: "move", from: "/0", path: "/6" },
            { op: "move", from: "/0", path: "/6" },
        ]);
    });

    test("repeated values do not hide a moved block", () => {
        const list: Json[] = Array.from({ length: 60 }, (_, i) => (i % 3 === 0 ? null : row(i)));
        expect(patchFor(list, [...list.slice(7), ...list.slice(0, 7)])).toHaveLength(7);
    });

    test("a custom hash decides alone, also when equal elements line up", () => {
        const patch = patchFor(rows, remove(3, 1, rows), { hash: () => 1 });
        expect(patch.at(-1)).toEqual({ op: "remove", path: "/39" });
        const seen = new Set<Json>();
        const byId = (value: Json) => {
            seen.add(value);
            return hash((value as { id: number }).id);
        };
        diff(rows, [...rows, row(100), row(101)], { hash: byId });
        expect(rows.every((value) => seen.has(value))).toBe(true);
    });

    test("added keys can copy from aligned elements, at their new position", () => {
        const list = [...rows.slice(1, 20), ...rows.slice(22)];
        expect(diff({ k: {}, list: rows }, { k: { z: rows[30] }, list })).toContainEqual({
            op: "copy",
            from: "/list/27",
            path: "/k/z",
        });
    });

    test("every combination of small changes can be applied", () => {
        const values: Json[] = [null, 1, row(1), row(2)];
        const lists: Json[][] = [[]];
        for (let i = 0; i < lists.length && lists[i].length < 4; i++) {
            for (const value of values) lists.push([...lists[i], value]);
        }
        const failed = lists.flatMap((a) => lists.filter((b) => !deepEquals(apply(a, diff(a, b)), b)));
        expect(failed).toEqual([]);
    });
});

describe("nested changes", () => {
    const counted = (v: Json, onRead: () => void) =>
        Object.defineProperty({}, "v", {
            enumerable: true,
            get: () => {
                onRead();
                return v;
            },
        }) as Json;
    const nest = (leaf: Json, wrap: (inner: Json, level: number) => Json) => {
        let doc = leaf;
        for (let i = 0; i < 200; i++) doc = wrap(doc, i);
        return doc;
    };

    test.each<[string, Json, Json, (inner: Json, level: number) => Json]>([
        ["arrays", 1, 2, (inner, i) => [inner, i]],
        ["replies", 1, 2, (inner, i) => ({ id: i, replies: [inner] })],
        ["replies after others", 1, 2, (inner, i) => ({ id: i, replies: [{ id: -i }, inner] })],
        ["objects around one that gains a key", {}, { added: true }, (inner, i) => ({ inner, id: i })],
    ])("reads the changed value a fixed number of times: %s", (_, oldValue, newValue, wrap) => {
        let reads = 0;
        const count = () => reads++;
        const a = nest(counted(oldValue, count), wrap);
        const b = nest(counted(newValue, count), wrap);
        const patch = diff(a, b);
        expect(reads).toBeLessThan(20);
        expect(deepEquals(apply(a, patch), b)).toBe(true);
    });

    test("the same object in several places is compared with each partner", () => {
        const shared = { list: [[1], [2]] };
        const a = { p: [[shared]], q: [[shared]], r: [[shared]] };
        const b = { p: [[{ list: [[1], [3]] }]], q: [[{ list: [[1], [2]] }]], r: [[{ list: [[4], [2]] }]] };
        expect(diff(a, b)).toEqual([
            { op: "replace", path: "/r/0/0/list/0/0", value: 4 },
            { op: "replace", path: "/p/0/0/list/1/0", value: 3 },
        ]);
        expect(deepEquals(apply(b, diff(b, a)), a)).toBe(true);
    });

    test("nothing is remembered after the call", () => {
        const a = [[[1]]];
        const b = [[[2]]];
        expect(diff(a, b)).toHaveLength(1);
        (b[0] as number[][])[0] = [1];
        (a[0] as number[][])[0] = [1];
        expect(diff(a, b)).toEqual([]);
    });
});

describe("diff - repeated elements", () => {
    const divider = { type: "divider" };
    const list: Json[] = Array.from({ length: 100 }, (_, id) => (id % 5 === 0 ? divider : { type: "row", id }));

    test.each([
        ["the first element removed", list.slice(1)],
        ["the last element removed", list.slice(0, -1)],
        ["a divider removed", list.toSpliced(50, 1)],
        ["a divider added in front", [divider, ...list]],
        ["a row added in front", [{ type: "row", id: -1 }, ...list]],
    ] as [string, Json[]][])("%s takes one operation", (_, changed) => {
        const patch = diff(list, changed);
        expect(patch).toHaveLength(1);
        expect(apply(list, patch)).toEqual(changed);
    });

    test("changes far apart do not affect the elements in between", () => {
        const changed = list.toSpliced(70, 1).toSpliced(2, 1);
        const patch = diff(list, changed);
        expect(patch.map((op) => op.op)).toEqual(["remove", "remove"]);
        expect(apply(list, patch)).toEqual(changed);
    });

    test("prefers the neighbours of an element over the first equal one", () => {
        expect(diff(["a", "b", "a"], ["b", "a"])).toEqual([{ op: "remove", path: "/0" }]);
    });
});

describe("diff - copying a value that only shares a hash", () => {
    test("adds the value instead of copying and correcting a different one", () => {
        expect(hash("b6")).toBe(hash("dp"));
        expect(diff({ a: "b6" }, { a: "b6", z: "dp" })).toEqual([{ op: "add", path: "/z", value: "dp" }]);
    });

    test("corrects a copy of the same source only once with a custom hash", () => {
        const byId = (val: Json) =>
            val !== null && typeof val === "object" && "id" in val ? hash(val.id as Json) : hash(val);
        const large = { id: 1, ...Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, i])) };
        const changed = [large, ...Array.from({ length: 20 }, () => ({ id: 1 }))];
        const patch = diff([0], changed, { hash: byId });
        expect(apply([0], patch)).toEqual(changed);
        expect(patch.length).toBeLessThan(75);
    });
});

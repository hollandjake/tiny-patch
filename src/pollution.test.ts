import { afterEach, describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { deepClone } from "./deepClone";
import { diff } from "./diff";
import { MissingError } from "./error";
import { hash } from "./hash";
import type { Patch } from "./patch";
import type { Json } from "./types";

const EVIL = '{"__proto__":{"polluted":1}}';
const sortedEntries = (value: unknown) => Object.entries(value as object).sort(([a], [b]) => (a < b ? -1 : 1));
const isPolluted = () => Object.hasOwn(Object.prototype, "polluted");

afterEach(() => {
    delete (Object.prototype as unknown as Record<string, unknown>).polluted;
});

describe("Prototype pollution", () => {
    test.for([
        ["add", [{ op: "add", path: "/__proto__/polluted", value: 1 }]],
        ["add (minified)", [["+", "/__proto__/polluted", 1]]],
        ["add (nested)", [{ op: "add", path: "/nested/__proto__/polluted", value: 1 }]],
        ["add through constructor", [{ op: "add", path: "/constructor/prototype/polluted", value: 1 }]],
        ["replace", [{ op: "replace", path: "/__proto__/polluted", value: 1 }]],
        ["replace constructor", [{ op: "replace", path: "/constructor", value: 1 }]],
        ["remove", [{ op: "remove", path: "/__proto__/toString" }]],
        ["remove an inherited key", [{ op: "remove", path: "/toString" }]],
        ["copy to", [{ op: "copy", from: "/x", path: "/__proto__/polluted" }]],
        ["copy from", [{ op: "copy", from: "/__proto__", path: "/y" }]],
        ["move to", [{ op: "move", from: "/x", path: "/__proto__/polluted" }]],
        ["move from", [{ op: "move", from: "/__proto__/toString", path: "/y" }]],
        ["test", [{ op: "test", path: "/__proto__/polluted", value: 1 }]],
    ] as [string, Patch][])("%s does not find an inherited key", ([, patch]) => {
        for (const preserveKeyOrder of [false, true]) {
            for (const mutate of [false, true]) {
                const target = { x: 1, nested: {} };
                expect(() => apply(target, patch, { preserveKeyOrder, mutate })).toThrow(MissingError);
                expect(target).toEqual({ x: 1, nested: {} });
                expect(isPolluted()).toBe(false);
                expect(Object.hasOwn(Object.prototype, "toString")).toBe(true);
            }
        }
    });

    test("an object that other code put on the prototype can not be changed", () => {
        const shared = {};
        (Object.prototype as unknown as Record<string, unknown>).polluted = shared;
        expect(() => apply({}, [["+", "/polluted/x", 1]], { mutate: true })).toThrow(MissingError);
        expect(shared).toEqual({});
    });

    describe.each([
        ["a number", 1],
        ["an object", {}],
    ])("%s that other code put on the prototype", (_, inherited) => {
        const document: Json = { a: 1, list: [{ x: 1 }, { x: [2] }] };
        const put = () => {
            (Object.prototype as unknown as Record<string, unknown>).polluted = inherited;
        };

        test("is not copied by apply or deepClone", () => {
            const text = JSON.stringify(document);
            put();
            expect(JSON.stringify(deepClone(document))).toBe(text);
            expect(JSON.stringify(apply(document, []))).toBe(text);
            expect(JSON.stringify(apply({}, [["+", "/v", document]]))).toBe(`{"v":${text}}`);
        });

        test("is not copied by a rename that keeps the key order", () => {
            put();
            for (const mutate of [false, true]) {
                const result = apply({ a: 1, b: 2 }, [[">", "/a", "/c"]], { preserveKeyOrder: true, mutate });
                expect(JSON.stringify(result)).toBe('{"c":1,"b":2}');
            }
        });

        test("does not change a hash or a patch", () => {
            const to: Json = { a: 1, list: [{ x: [2] }, { x: 1, y: 3 }], copy: { x: [2] }, new: { z: [1] } };
            const run = () => [hash(document), JSON.stringify(diff(document, to)), JSON.stringify(diff(to, document))];
            const expected = run();
            put();
            expect(run()).toEqual(expected);
        });
    });

    describe.each(["__proto__", "constructor", "toString", "hasOwnProperty"])("%s is an ordinary key", (key) => {
        const parse = (json: string): Json => JSON.parse(json.replaceAll("KEY", key));
        const fillers: Patch = Array.from({ length: 40 }, () => ["?", "/a", 1]);

        test.each([
            ["add", '[["+","/KEY",{"x":1}]]', '{"a":1,"b":{}}', '{"a":1,"b":{},"KEY":{"x":1}}'],
            ["add inside", '[["+","/KEY/x",1]]', '{"a":1,"KEY":{}}', '{"a":1,"KEY":{"x":1}}'],
            ["add nested", '[["+","/b/KEY",1]]', '{"a":1,"b":{}}', '{"a":1,"b":{"KEY":1}}'],
            ["replace", '[["~","/KEY",2]]', '{"a":1,"KEY":{"x":1}}', '{"a":1,"KEY":2}'],
            ["remove", '[["-","/KEY"]]', '{"a":1,"KEY":{"x":1}}', '{"a":1}'],
            ["remove inside", '[["-","/KEY/x"]]', '{"a":1,"KEY":{"x":1}}', '{"a":1,"KEY":{}}'],
            ["copy to", '[["^","/a","/KEY"]]', '{"a":1}', '{"a":1,"KEY":1}'],
            ["copy from", '[["^","/KEY","/b"]]', '{"a":1,"KEY":{"x":1}}', '{"a":1,"KEY":{"x":1},"b":{"x":1}}'],
            ["move to", '[[">","/b","/KEY"]]', '{"a":1,"b":{"x":1}}', '{"a":1,"KEY":{"x":1}}'],
            ["move from", '[[">","/KEY","/b"]]', '{"a":1,"KEY":{"x":1}}', '{"a":1,"b":{"x":1}}'],
            [
                "a batch",
                '[[">","/b","/c"],[">","/d","/KEY"],["+","/e",1],[">","/KEY","/f"]]',
                '{"a":1,"b":2,"d":{"x":1}}',
                '{"a":1,"c":2,"f":{"x":1},"e":1}',
            ],
            ["test", '[["?","/KEY",{"x":1}]]', '{"a":1,"KEY":{"x":1}}', '{"a":1,"KEY":{"x":1}}'],
        ])("%s", (name, patch, from, to) => {
            for (const preserveKeyOrder of [false, true]) {
                for (const mutate of [false, true]) {
                    for (const before of [[], fillers]) {
                        const result = apply(parse(from), [...before, ...(parse(patch) as unknown as Patch)], {
                            preserveKeyOrder,
                            mutate,
                        });
                        expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
                        if (name === "a batch") expect(sortedEntries(result)).toEqual(sortedEntries(parse(to)));
                        else expect(JSON.stringify(result)).toBe(JSON.stringify(parse(to)));
                    }
                }
            }
        });

        test("many renames of a large object keep it as data", () => {
            const target = Object.fromEntries(Array.from({ length: 9000 }, (_, i) => [`k${i}`, i]));
            const patch: Patch = [];
            for (let i = 0; i < 20; i++)
                patch.push([">", `/k${i}`, `/${key}`], ["?", "/k99", 99], [">", `/${key}`, `/n${i}`]);
            patch.push([">", "/k50", `/${key}`]);
            for (const preserveKeyOrder of [false, true]) {
                const result = apply(target, patch, { preserveKeyOrder }) as { [name: string]: Json };
                expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
                expect(Object.getOwnPropertyDescriptor(result, key)?.value).toBe(50);
                expect(result.n19).toBe(19);
                expect(Object.keys(result).length).toBe(9000);
            }
        });

        test("diff creates a patch that apply accepts", () => {
            const documents = [
                "{}",
                '{"KEY":1}',
                '{"KEY":{}}',
                '{"KEY":{"x":1}}',
                '{"b":{"x":1}}',
                '{"b":{"KEY":[1]}}',
            ];
            for (const from of documents.map(parse)) {
                for (const to of documents.map(parse)) {
                    expect(JSON.stringify(apply(from, diff(from, to)))).toBe(JSON.stringify(to));
                }
            }
        });
    });

    describe("an own __proto__ key in a value stays plain data", () => {
        const expectPlainData = (expect: typeof import("bun:test").expect, value: unknown) => {
            expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
            expect((value as { polluted?: unknown }).polluted).toBeUndefined();
            expect(JSON.stringify(value)).toBe(EVIL);
        };

        test("deepClone", () => {
            expectPlainData(expect, deepClone(JSON.parse(EVIL)));
            expect(JSON.stringify(deepClone(JSON.parse('{"__proto__":1}')))).toBe('{"__proto__":1}');
        });

        test("deepClone past the recursion limit", () => {
            let deep = JSON.parse(EVIL);
            for (let i = 0; i < 100_000; i++) deep = [deep];

            let cloned = deepClone(deep);
            while (Array.isArray(cloned)) cloned = cloned[0];
            expectPlainData(expect, cloned);
        });

        test("apply target", () => {
            expectPlainData(expect, apply(JSON.parse(EVIL), []));
        });

        test.for(["add", "replace"] as const)("%s value", (op) => {
            const result = apply({ x: 1 }, [{ op, path: "/x", value: JSON.parse(EVIL) }]) as { x: Json };
            expectPlainData(expect, result.x);
        });

        test("sibling of a key renamed with preserveKeyOrder", () => {
            const a = JSON.parse('{"a":1,"__proto__":{"polluted":1}}');
            const result = apply(a, [{ op: "move", from: "/a", path: "/b" }], { preserveKeyOrder: true });
            expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
            expect(JSON.stringify(result)).toBe('{"b":1,"__proto__":{"polluted":1}}');
        });
    });
});

import { afterEach, describe, test } from "vitest";
import { apply } from "./apply";
import { deepClone } from "./deepClone";
import { PointerError } from "./error";
import type { Patch } from "./patch";
import type { Json } from "./types";

const EVIL = '{"__proto__":{"polluted":1}}';
const isPolluted = () => Object.hasOwn(Object.prototype, "polluted");

afterEach(() => {
    // Keep a regression in one test from leaking into the others
    delete (Object.prototype as unknown as Record<string, unknown>).polluted;
});

describe("Prototype pollution", () => {
    test.for([
        ["add", [{ op: "add", path: "/__proto__/polluted", value: 1 }]],
        ["add (minified)", [["+", "/__proto__/polluted", 1]]],
        ["add (nested)", [{ op: "add", path: "/nested/__proto__/polluted", value: 1 }]],
        ["replace", [{ op: "replace", path: "/__proto__/polluted", value: 1 }]],
        ["remove", [{ op: "remove", path: "/__proto__/toString" }]],
        ["copy to", [{ op: "copy", from: "/x", path: "/__proto__/polluted" }]],
        ["copy from", [{ op: "copy", from: "/__proto__", path: "/y" }]],
        ["move to", [{ op: "move", from: "/x", path: "/__proto__/polluted" }]],
        ["move from", [{ op: "move", from: "/__proto__/toString", path: "/y" }]],
        ["test", [{ op: "test", path: "/__proto__/polluted", value: 1 }]],
        ["add as the final key", [{ op: "add", path: "/__proto__", value: { polluted: 1 } }]],
        ["replace as the final key", [{ op: "replace", path: "/__proto__", value: { polluted: 1 } }]],
        ["move as the final key", [{ op: "move", from: "/nested", path: "/__proto__" }]],
    ] as [string, Patch][])("%s through __proto__ is rejected", ([, patch], { expect }) => {
        for (const preserveKeyOrder of [false, true]) {
            expect(() => apply({ x: 1, nested: {} }, patch, { preserveKeyOrder })).toThrow(PointerError);
            expect(isPolluted()).toBe(false);
            expect(Object.hasOwn(Object.prototype, "toString")).toBe(true);
        }
    });

    test("constructor.prototype is not reachable", ({ expect }) => {
        expect(() => apply({}, [["+", "/constructor/prototype/polluted", 1]])).toThrow(PointerError);
        expect(isPolluted()).toBe(false);
    });

    test("constructor and prototype remain usable as ordinary keys", ({ expect }) => {
        const a = { constructor: { prototype: {} } } as unknown as Json;
        expect(apply(a, [["+", "/constructor/prototype/ok", 1]])).toEqual({ constructor: { prototype: { ok: 1 } } });
    });

    describe("an own __proto__ key in a value stays plain data", () => {
        const expectPlainData = (expect: typeof import("vitest")["expect"], value: unknown) => {
            expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
            expect((value as { polluted?: unknown }).polluted).toBeUndefined();
            expect(JSON.stringify(value)).toBe(EVIL);
        };

        test("deepClone", ({ expect }) => {
            expectPlainData(expect, deepClone(JSON.parse(EVIL)));
            expect(JSON.stringify(deepClone(JSON.parse('{"__proto__":1}')))).toBe('{"__proto__":1}');
        });

        test("deepClone past the recursion limit", ({ expect }) => {
            let deep = JSON.parse(EVIL);
            for (let i = 0; i < 100_000; i++) deep = [deep];

            let cloned = deepClone(deep);
            while (Array.isArray(cloned)) cloned = cloned[0];
            expectPlainData(expect, cloned);
        });

        test("apply target", ({ expect }) => {
            expectPlainData(expect, apply(JSON.parse(EVIL), []));
        });

        test.for(["add", "replace"] as const)("%s value", (op, { expect }) => {
            const result = apply({ x: 1 }, [{ op, path: "/x", value: JSON.parse(EVIL) }]) as { x: Json };
            expectPlainData(expect, result.x);
        });

        test("sibling of a key renamed with preserveKeyOrder", ({ expect }) => {
            const a = JSON.parse('{"a":1,"__proto__":{"polluted":1}}');
            const result = apply(a, [{ op: "move", from: "/a", path: "/b" }], { preserveKeyOrder: true });
            expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
            expect(JSON.stringify(result)).toBe('{"b":1,"__proto__":{"polluted":1}}');
        });
    });
});

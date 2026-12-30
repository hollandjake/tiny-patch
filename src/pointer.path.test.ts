import { describe, expect, test } from "bun:test";
import { apply } from "./apply";
import { MissingError, PointerError } from "./error";
import type { Patch } from "./patch";
import { depth, evaluatePath, isInside } from "./pointer";
import type { Json } from "./types";

function errorOf(run: () => unknown): unknown {
    try {
        run();
    } catch (e) {
        return e;
    }
    throw new Error("Nothing was thrown");
}

describe("evaluatePath", () => {
    const long = "k".repeat(100);

    test.each([
        ["", undefined, undefined],
        ["/", "", 1],
        ["/a/", "", 2],
        ["/a//b", "b", 3],
        ["/~01", "~1", 4],
        ["/x~1y/~0", "~", 5],
        ["/list/1", "1", 7],
        ["/list/-", "1", 7],
        [`/${long}/${long}`, long, 8],
    ])("resolves %j", (path, key, value) => {
        const root: Json = {
            "": 1,
            a: { "": { b: 3 } },
            "~1": 4,
            "x/y": { "~": 5 },
            list: [6, 7],
            [long]: { [long]: 8 },
        };
        if (path === "/a/") root.a = { "": 2 };
        const [, foundKey, found] = evaluatePath(path, root, true);
        expect(foundKey).toBe(key);
        expect(found).toEqual((path === "" ? root : value) as Json);
    });

    test("rejects __proto__ at every level", () => {
        for (const path of ["/__proto__", "/a/__proto__", "/__proto__/a", "/a/__proto__/b"]) {
            expect(() => evaluatePath(path, { a: {} })).toThrow(PointerError);
        }
        expect(() => evaluatePath("/a/__proto__", { a: {} })).toThrow(
            "Forbidden key '__proto__' in pointer 'a,__proto__'",
        );
    });

    test.each(["01", "-0", "1.0", "1e0", " 1", "", "-1"])("rejects the array index %j", (index) => {
        expect(() => evaluatePath(`/${index}`, [1, 2])).toThrow(PointerError);
        expect(() => evaluatePath(`/0/${index}/a`, [[1, 2]])).toThrow(PointerError);
    });

    test("a MissingError has all the decoded tokens, also those after the missing one", () => {
        const error = errorOf(() => evaluatePath("/a~1b/c/~0d", {}, true)) as MissingError;
        expect(error).toBeInstanceOf(MissingError);
        expect(error.tokens).toEqual(["a/b", "c", "~d"]);
    });

    test("rejects a pointer that does not start with a slash before looking at the document", () => {
        expect(() => evaluatePath("a", undefined, true)).toThrow(
            "Invalid pointer 'a', must be empty or start with '/'",
        );
    });
});

describe("depth", () => {
    test.each([
        ["", 0],
        ["/", 1],
        ["/a", 1],
        ["/a/", 2],
        ["/a~1b/c", 2],
    ])("of %j is %i", (pointer, expected) => {
        expect(depth(pointer)).toBe(expected);
    });
});

describe("isInside", () => {
    test.each([
        ["/a/b", "/a", true],
        ["/a", "", true],
        ["/a/", "/a", true],
        ["/a", "/a", false],
        ["/ab", "/a", false],
        ["/a", "/a/b", false],
        ["", "", false],
        ["/a~0/b", "/a~", true],
        ["/a~/b", "/a~0", true],
        ["/a~1b", "/a", false],
        ["/a/~0", "/a", true],
    ])("%j in %j is %p", (pointer, ancestor, expected) => {
        expect(isInside(pointer, ancestor)).toBe(expected);
    });
});

describe("move", () => {
    test.each([
        ["/a", "/a/b"],
        ["/a~", "/a~0/b"],
        ["", "/a"],
    ])("can not move %j into itself at %j", (from, path) => {
        const document = { a: { b: 1 }, "a~": { b: 1 } };
        const patch: Patch = [{ op: "move", from, path }];
        expect(() => apply(document, patch, { mutate: true })).toThrow(MissingError);
        expect(document).toEqual({ a: { b: 1 }, "a~": { b: 1 } });
    });

    test("reports an invalid from before an invalid path", () => {
        expect(() => apply({}, [{ op: "move", from: "x", path: "y" }])).toThrow("Invalid pointer 'x'");
        expect(() => apply({}, [{ op: "move", from: "/x", path: "y" }])).toThrow("Invalid pointer 'y'");
    });

    test("renames a key with escapes in place", () => {
        const document = { "p/q": { "~a": 1, b: 2 } };
        const patch: Patch = [{ op: "move", from: "/p~1q/~0a", path: "/p~1q/c~1d" }];
        expect(JSON.stringify(apply(document, patch, { preserveKeyOrder: true }))).toBe('{"p/q":{"c/d":1,"b":2}}');
    });
});

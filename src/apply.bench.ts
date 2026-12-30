import { withCodSpeed } from "@codspeed/tinybench-plugin";
import { Bench } from "tinybench";
import { apply } from "./apply";
import { TestError } from "./error";
import type { Maxi } from "./patch";
import type { Json } from "./types";

const baseNoBar = {
    foo: 1,
    baz: [
        {
            qux: "hello",
        },
    ],
};

const base = {
    ...baseNoBar,
    bar: [1, 2, 3, 4],
};

const actions = {
    add: {
        base: baseNoBar,
        op: { op: "add", path: "/bar", value: [1, 2, 3, 4] },
        expected: base,
    },
    remove: {
        base,
        op: { op: "remove", path: "/bar" },
        expected: baseNoBar,
    },
    replace: {
        base,
        op: { op: "replace", path: "/foo", value: [5, 6, 7, 8] },
        expected: { ...base, foo: [5, 6, 7, 8] },
    },
    move: {
        base,
        op: { op: "move", from: "/baz/0", path: "/bar/0" },
        expected: { ...base, baz: [], bar: [{ qux: "hello" }, 1, 2, 3, 4] },
    },
    copy: {
        base,
        op: { op: "copy", from: "/baz/0", path: "/bar/0" },
        expected: { ...base, bar: [{ qux: "hello" }, 1, 2, 3, 4] },
    },
    test: {
        base,
        op: {
            op: "test",
            path: "/baz",
            value: [{ qux: "hello" }],
        },
        expected: base,
    },
} satisfies Record<string, { base: Json; op: Maxi.Op; expected: Json }>;

const bench = withCodSpeed(new Bench({ name: "apply" }));

Object.entries(actions).forEach(([action, { base, op }]) => {
    bench.add(action, () => {
        apply(base, [op]);
    });
});

const rows = {
    version: 2,
    rows: Array.from({ length: 1000 }, (_, id) => ({ id, name: `user ${id}`, tags: ["a", "b"] })),
};

bench.add("failed leading test, 1000 rows", () => {
    try {
        apply(rows, [{ op: "test", path: "/version", value: 1 }]);
    } catch (e) {
        if (!(e instanceof TestError)) throw e;
    }
});

bench.add("replace root, 1000 rows", () => {
    apply(rows, [{ op: "replace", path: "", value: {} }]);
});

let version = 0;
bench.add("replace one value, 1000 rows", () => {
    apply(rows, [{ op: "replace", path: "/rows/500/name", value: `user ${version++}` }]);
});
const mutableRows = structuredClone(rows);
bench.add("replace one value, 1000 rows, mutating", () => {
    apply(mutableRows, [{ op: "replace", path: "/rows/500/name", value: `user ${version++}` }], { mutate: true });
});

for (const count of [5, 100]) {
    const target = Object.fromEntries(Array.from({ length: count }, (_, i) => [`key${i}`, i]));
    const patch = Object.keys(target).map((key): Maxi.Op => ({ op: "move", from: `/${key}`, path: `/new_${key}` }));
    bench.add(`rename ${count} keys, preserving order`, () => {
        apply(target, patch, { preserveKeyOrder: true });
    });
}

const manyKeys = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`key${i}`, i]));
const manyRenames = Object.keys(manyKeys).map((key): Maxi.Op => ({ op: "move", from: `/${key}`, path: `/new_${key}` }));
bench.add("rename 1000 keys", () => {
    apply(manyKeys, manyRenames);
});

const mixedPatch = manyRenames
    .slice(0, 50)
    .flatMap((rename, i): Maxi.Op[] => [rename, { op: "add", path: `/added${i}`, value: i }]);
bench.add("rename 50 of 1000 keys and add 50, preserving order", () => {
    apply(manyKeys, mixedPatch, { preserveKeyOrder: true });
});

const testedRenames = manyRenames.flatMap((rename, i): Maxi.Op[] => [
    rename,
    { op: "test", path: rename.path, value: i },
]);
bench.add("rename 1000 keys and test each, preserving order", () => {
    apply(manyKeys, testedRenames, { preserveKeyOrder: true });
});

const longList = Array.from({ length: 5000 }, (_, i) => i);
const manyRemovals = Array.from({ length: 500 }, (_, i): Maxi.Op => ({ op: "remove", path: `/${i * 9}` }));
bench.add("remove 500 of 5000 elements", () => {
    apply(longList, manyRemovals);
});

const manyMoves = Array.from({ length: 1000 }, (_, i): Maxi.Op => ({
    op: "move",
    from: `/${(i * 7919) % 20000}`,
    path: `/${(i * 104729) % 20000}`,
}));
const veryLongList = Array.from({ length: 20000 }, (_, i) => i);
bench.add("1000 scattered moves in 20000 elements", () => {
    apply(veryLongList, manyMoves);
});

await bench.run();
console.table(bench.table());

import { withCodSpeed } from "@codspeed/tinybench-plugin";
import { Bench } from "tinybench";
import { diff } from "./diff";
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

const recordsFrom = (from: number) =>
    Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`k${from + i}`, { id: from + i, tags: ["a", "b"] }]));

const scenarios = {
    add: {
        oldVal: baseNoBar,
        newVal: base,
    },
    remove: {
        oldVal: base,
        newVal: baseNoBar,
    },
    replace: {
        oldVal: base,
        newVal: { ...base, foo: [5, 6, 7, 8] },
    },
    move: {
        oldVal: base,
        newVal: { ...base, baz: [], bar: [{ qux: "hello" }, 1, 2, 3, 4] },
    },
    copy: {
        oldVal: base,
        newVal: { ...base, bar: [{ qux: "hello" }, 1, 2, 3, 4] },
    },
    "add 1000 keys": {
        oldVal: { version: 1 },
        newVal: { version: 1, ...recordsFrom(0) },
    },
    "replace 1000 keys": {
        oldVal: recordsFrom(0),
        newVal: recordsFrom(1000),
    },
} satisfies Record<string, { oldVal: Json; newVal: Json }>;

const records = Object.fromEntries(
    Array.from({ length: 1000 }, (_, i) => [`k${i}`, { id: i, name: `user ${i}`, tags: ["a", "b"] }]),
);
const edited = { ...records, k500: { ...records.k500, name: "edited" } };

const renamed = Object.fromEntries(Object.entries(records).map(([key, value]) => [`new ${key}`, value]));
const flags = (prefix: string) =>
    Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`${prefix}${i}`, i % 2 === 0]));

const largeMapScenarios = {
    "rename 1000 keys": { oldVal: records, newVal: renamed },
    "rename 1000 flags": { oldVal: flags("old"), newVal: flags("new") },
    "edit in large map (shared)": { oldVal: records, newVal: edited },
    "edit in large map (parsed)": { oldVal: records, newVal: structuredClone(edited) },
} satisfies Record<string, { oldVal: Json; newVal: Json }>;

const rows = Array.from({ length: 1000 }, (_, id) => ({ id, name: `user ${id}` }));
const withOneEdit = rows.map((row) => (row.id === 500 ? { ...row, name: "edited" } : row));

const comments = Array.from({ length: 200 }, (_, i) => ({ id: `c${i}`, text: `text c${i}`, likes: 3, replies: [] }));

const largeArrayScenarios = {
    "similar comments, 5 removed": { oldVal: comments, newVal: comments.filter((_, i) => i % 40 !== 7) },
    "large array, first moved to last": { oldVal: rows, newVal: [...rows.slice(1), rows[0]] },
    "large array, 30 removed": { oldVal: rows, newVal: rows.filter(({ id }) => id % 33 !== 1) },
    "large array, 3 removed (shared)": { oldVal: rows, newVal: rows.filter(({ id }) => id % 333 !== 100) },
    "large array, every 5th edited (parsed)": {
        oldVal: rows,
        newVal: rows.map(({ id, name }) => ({ id, name: id % 5 === 0 ? "edited" : name })),
    },
    "large array, all edited (parsed)": {
        oldVal: rows.map((row) => ({ ...row, tags: ["a", "b"], score: row.id * 2 })),
        newVal: rows.map((row) => ({ ...row, tags: ["a", "b"], score: row.id * 2 + 1 })),
    },
    "large array, reversed": { oldVal: rows, newVal: [...rows].reverse() },
    "large array, one edit (shared)": { oldVal: rows, newVal: withOneEdit },
    "large array, one edit (parsed)": { oldVal: rows, newVal: structuredClone(withOneEdit) },
    "large array, doubled": { oldVal: rows, newVal: [...rows, ...rows.map((row) => ({ ...row, name: "new" }))] },
} satisfies Record<string, { oldVal: Json; newVal: Json }>;

const replyChain = (depth: number, body: string): Json => ({
    id: depth,
    body: depth === 0 ? body : `comment ${depth}`,
    replies: depth === 0 ? [] : [replyChain(depth - 1, body)],
});

const nestedArrays = (depth: number, before: Json[], bottom: Json, after: Json[]): Json => {
    let value = bottom;
    for (let i = 0; i < depth; i++) value = [...before, value, ...after];
    return value;
};
const numbers = Array.from({ length: 1000 }, (_, i) => i);

const nestedRenames = (depth: number, wrap: (value: Json) => Json): Json => {
    let value: Json = null;
    for (let i = 0; i < depth; i++) value = wrap(value);
    return value;
};

const nestedScenarios = {
    "rename at each of 400 levels": {
        oldVal: nestedRenames(400, (child) => ({ child, old: 1 })),
        newVal: nestedRenames(400, (child) => ({ child, new: 1 })),
    },
    "move from 1000 objects into one": {
        oldVal: { all: {}, ...Object.fromEntries(rows.map(({ id, name }) => [`user${id}`, { name }])) },
        newVal: {
            all: Object.fromEntries(rows.map(({ id, name }) => [`name${id}`, name])),
            ...Object.fromEntries(rows.map(({ id }) => [`user${id}`, {}])),
        },
    },
    "reply chain, 30 levels": { oldVal: replyChain(30, "old"), newVal: replyChain(30, "new") },
    "reply chain, 200 levels": { oldVal: replyChain(200, "old"), newVal: replyChain(200, "new") },
    "nested arrays, 200 levels shifted": {
        oldVal: nestedArrays(200, [0], [...numbers, "old"], []),
        newVal: nestedArrays(200, [1], [...numbers, "new"], [1]),
    },
    "nested arrays, 200 levels around 1000 edits": {
        oldVal: nestedArrays(200, [], numbers, []),
        newVal: nestedArrays(
            200,
            [],
            numbers.map((n) => -n - 1),
            [],
        ),
    },
} satisfies Record<string, { oldVal: Json; newVal: Json }>;

const bench = withCodSpeed(new Bench({ name: "diff" }));

Object.entries({ ...scenarios, ...largeMapScenarios, ...largeArrayScenarios, ...nestedScenarios }).forEach(
    ([action, { oldVal, newVal }]) => {
        bench.add(action, () => {
            diff(oldVal, newVal);
        });
    },
);

await bench.run();
console.table(bench.table());

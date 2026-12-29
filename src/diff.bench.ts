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
} satisfies Record<string, { oldVal: Json; newVal: Json }>;

const bench = withCodSpeed(new Bench({ name: "diff" }));

Object.entries(scenarios).forEach(([action, { oldVal, newVal }]) => {
    bench.add(action, () => {
        diff(oldVal, newVal);
    });
});

await bench.run();
console.table(bench.table());

import jsonpatch from "fast-json-patch";
import * as tinypatch from "tiny-patch";

const BATCH = 500;
const ROUNDS = 150;
const WARMUP_ROUNDS = 50;

type Run = (input: any) => unknown;
type Case = { name: string; group: "apply" | "diff"; input: () => any; expected: unknown; runs: Record<string, Run> };

export type SuiteResults = { name: string; group: "apply" | "diff"; durations: Record<string, number> }[];

const small = () => ({ foo: 1, baz: [{ qux: "hello" }] });
const withBar = () => ({ ...small(), bar: [1, 2, 3, 4] });

function applyCase(name: string, document: () => any, operation: () => tinypatch.Maxi.Op, expected: unknown): Case {
    return {
        name,
        group: "apply",
        input: () => ({ document: document(), patch: [operation()] }),
        expected,
        runs: {
            "Fast-JSON-Patch": ({ document, patch }) => jsonpatch.applyPatch(document, patch).newDocument,
            "tiny-patch": ({ document, patch }) => tinypatch.apply(document, patch),
            "tiny-patch (mutate)": ({ document, patch }) => tinypatch.apply(document, patch, { mutate: true }),
            "tiny-patch (mutate, reusePatchValues)": ({ document, patch }) =>
                tinypatch.apply(document, patch, { mutate: true, reusePatchValues: true }),
        },
    };
}

const person = () => ({
    firstName: "Albert",
    lastName: "Einstein",
    phoneNumbers: [{ number: "12345" }, { number: "45353" }],
});

const changedPerson = () => ({
    firstName: "Joachim",
    lastName: "Wester",
    phoneNumbers: [{ number: "123" }, { number: "456" }],
});

const personWithMobile = () => ({
    firstName: "Joachim",
    lastName: "Wester",
    mobileNumbers: [{ number: "12345" }, { number: "45353" }],
});

const shallow = () => ({
    shallow: {
        firstName: "Tomek",
        lastName: "Wytrebowicz",
        mobileNumbers: [{ number: "12345" }, { number: "45353" }],
    },
});

function deep() {
    const root: any = shallow();
    let node = root;
    for (let depth = 0; depth < 10; depth++) {
        node.nested = shallow();
        node = node.nested;
    }
    return root;
}

function observed() {
    const document = person();
    const observer = jsonpatch.observe(document);
    Object.assign(document, changedPerson());
    return { document, observer, snapshot: person(), other: person() };
}

function generate({ snapshot, document }: any) {
    const patch = tinypatch.diff(snapshot, document);
    tinypatch.apply(snapshot, patch, { mutate: true });
    return patch;
}

const CASES: Case[] = [
    applyCase("add operation", small, () => ({ op: "add", path: "/bar", value: [1, 2, 3, 4] }), withBar()),
    applyCase("remove operation", withBar, () => ({ op: "remove", path: "/bar" }), small()),
    applyCase("replace operation", small, () => ({ op: "replace", path: "/foo", value: [1, 2, 3, 4] }), {
        ...small(),
        foo: [1, 2, 3, 4],
    }),
    applyCase("move operation", withBar, () => ({ op: "move", from: "/baz/0", path: "/bar/0" }), {
        foo: 1,
        baz: [],
        bar: [{ qux: "hello" }, 1, 2, 3, 4],
    }),
    applyCase("copy operation", withBar, () => ({ op: "copy", from: "/baz/0", path: "/bar/0" }), {
        ...small(),
        bar: [{ qux: "hello" }, 1, 2, 3, 4],
    }),
    applyCase("test operation", small, () => ({ op: "test", path: "/baz", value: [{ qux: "hello" }] }), small()),
    {
        name: "generate operation",
        group: "diff",
        input: observed,
        expected: changedPerson(),
        runs: {
            "Fast-JSON-Patch": ({ observer }) => jsonpatch.generate(observer),
            "tiny-patch": generate,
        },
    },
    {
        name: "generate operation and re-apply",
        group: "diff",
        input: observed,
        expected: changedPerson(),
        runs: {
            "Fast-JSON-Patch": ({ observer, other }) =>
                jsonpatch.applyPatch(other, jsonpatch.generate(observer)).newDocument,
            "tiny-patch": (input) => tinypatch.apply(input.other, generate(input), { mutate: true }),
        },
    },
    {
        name: "compare operation",
        group: "diff",
        input: () => [person(), personWithMobile()],
        expected: personWithMobile(),
        runs: {
            "Fast-JSON-Patch": ([from, to]) => jsonpatch.compare(from, to),
            "tiny-patch": ([from, to]) => tinypatch.diff(from, to),
        },
    },
    {
        name: "compare operation same but deep objects",
        group: "diff",
        input: () => {
            const document = deep();
            return [document, document];
        },
        expected: deep(),
        runs: {
            "Fast-JSON-Patch": ([from, to]) => jsonpatch.compare(from, to),
            "tiny-patch": ([from, to]) => tinypatch.diff(from, to),
        },
    },
];

function check({ name, input, expected, runs }: Case) {
    for (const [library, run] of Object.entries(runs)) {
        const value = input();
        const from = Array.isArray(value) ? value[0] : person();
        const result = run(value) as any;
        const isPatch = Array.isArray(result) && (Array.isArray(value) || !name.includes("re-apply"));
        const document = isPatch ? tinypatch.apply(from, result) : result;
        if (!tinypatch.deepEquals(document, expected as any)) throw new Error(`${library}: wrong result for ${name}`);
    }
}

function median(values: number[]): number {
    return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

(globalThis as any).window ??= new EventTarget();
for (const suiteCase of CASES) check(suiteCase);

const samples = CASES.map(({ runs }) => Object.fromEntries(Object.keys(runs).map((name) => [name, [] as number[]])));
let sink: unknown;
for (let round = -WARMUP_ROUNDS; round < ROUNDS; round++) {
    for (const [i, { input, runs }] of CASES.entries()) {
        const entries = Object.entries(runs);
        const first = (round + WARMUP_ROUNDS) % entries.length;
        for (const [name, run] of [...entries.slice(first), ...entries.slice(0, first)]) {
            const inputs = Array.from({ length: BATCH }, input);
            const start = process.hrtime.bigint();
            for (const value of inputs) sink = run(value);
            const end = process.hrtime.bigint();
            if (round >= 0) samples[i][name].push(Number(end - start) / BATCH);
        }
    }
}
if (sink === undefined) throw new Error("Nothing was measured");

const results: SuiteResults = CASES.map(({ name, group }, i) => ({
    name,
    group,
    durations: Object.fromEntries(Object.entries(samples[i]).map(([library, values]) => [library, median(values)])),
}));
console.log(JSON.stringify(results));

import { expect } from "bun:test";
import * as fc from "fast-check";
import { applyPatch } from "rfc6902";
import { apply, diff, hash, type HashFn, type Json, minify } from "../src";
import { change, fuzz, json, longListChange } from "./setup";

const byId: HashFn = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value) && "id" in value
        ? hash(value.id)
        : hash(value);

const HASHES: Record<string, HashFn | undefined> = {
    default: undefined,
    byId,
    colliding: (value) => hash(value) % 3,
    constant: () => 0,
    invalid: () => Number.NaN,
};
const hashName = fc.constantFrom(...Object.keys(HASHES));

const roundTrips = (from: Json, to: Json, name: string) => {
    const options = { hash: HASHES[name] };
    const before = JSON.stringify([from, to]);
    const patch = diff(from, to, options);

    expect(apply(from, patch)).toEqual(to);
    expect(diff(from, to, { ...options, transform: "minify" })).toEqual(minify(patch));
    expect(JSON.stringify([from, to])).toBe(before);

    if (patch.some(({ path }) => path === "")) return;
    const reference = structuredClone(from);
    expect(applyPatch(reference, patch)).toEqual(patch.map(() => null));
    expect(reference).toEqual(to);
};

function shareEqualValues(from: Json, to: Json): Json {
    const known = new Map<string, Json>();
    JSON.stringify(from, (_, value) => {
        if (value !== null && typeof value === "object") known.set(JSON.stringify(value), value);
        return value;
    });
    const share = (value: Json): Json => {
        if (value === null || typeof value !== "object") return value;
        const same = known.get(JSON.stringify(value));
        if (same !== undefined) return same;
        if (Array.isArray(value)) return value.map(share);
        return Object.fromEntries(Object.entries(value).map(([key, member]) => [key, share(member)]));
    };
    return share(to);
}

fuzz(
    "diff of an edited document gives a patch that creates it",
    fc.property(change, hashName, ({ from, to }, name) => roundTrips(from, to, name)),
);

fuzz(
    "diff of an edited document that shares values gives a patch that creates it",

    fc.property(change, hashName, ({ from, to }, name) => roundTrips(from, shareEqualValues(from, to), name)),
);

fuzz(
    "diff of unrelated documents gives a patch that creates the second",
    fc.property(json, json, hashName, roundTrips),
);

fuzz(
    "diff of long lists gives a patch that creates the second",
    fc.property(longListChange, ({ from, to }) => roundTrips(from, to, "default")),
);

const LIST_LENGTH = 20_000;
const MAX_MILLISECONDS = 3000;

const pattern = fc.array(json, { minLength: 1, maxLength: 8, size: "small" });
const layout = fc.record({ isNumbered: fc.boolean(), isReversed: fc.boolean(), isObject: fc.boolean() });

const createMembers = (values: Json[], { isNumbered, isReversed, isObject }: { [Key in string]: boolean }) => {
    const members = Array.from({ length: LIST_LENGTH }, (_, i): Json => {
        const value = values[i % values.length];
        return isNumbered ? { value, i } : value;
    });
    if (isReversed) members.reverse();
    return isObject ? Object.fromEntries(members.map((value, i) => [`${isReversed}${i}`, value])) : members;
};

fuzz(
    `diff and apply take under ${MAX_MILLISECONDS} ms for lists and objects of ${LIST_LENGTH} members`,
    fc.property(pattern, pattern, layout, layout, (oldValues, newValues, oldLayout, newLayout) => {
        const from = createMembers(oldValues, oldLayout);
        const to = createMembers(newValues, newLayout);
        const start = performance.now();
        const result = apply(from, diff(from, to));
        expect(performance.now() - start).toBeLessThan(MAX_MILLISECONDS);
        expect(result).toEqual(to);
    }),
);

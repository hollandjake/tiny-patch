import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { apply } from "./apply";
import { diff } from "./diff";
import type { Json } from "./types";
import { ValueMap } from "./valueMap";

const values = [
    ...[0, 1, -1, 2 ** 31 - 1, -(2 ** 31), 2 ** 31, 2 ** 32, 2 ** 53, -(2 ** 53)],
    ...[1.5, -1.5, 0.1, 5e-324, 1e308, -1e308, Infinity, -Infinity, NaN],
    ...["", "x", "0", "1", "00", "1.5", "65536", "4294967296", "1".repeat(16), "1".repeat(17)],
    ...["\0", "\u00001", "\0\0", `\0${"1".repeat(17)}`, true, false, null, undefined, {}, []],
];

const random = spyOn(Math, "random");
afterEach(() => {
    random.mockReset();
});

const fill = <V>(map: ValueMap<V>, entry: V, count = 100) => {
    for (let i = 0; i < count; i++) map.set(`filler ${i}`, entry);
};

describe("ValueMap", () => {
    test.for([0, 0.25, 0.5, 0.75, 0.999_999])("keeps every value apart when the random number is %d", (number) => {
        random.mockReturnValue(number);
        for (const count of [0, 50, 100]) {
            const map = new ValueMap<number>();
            fill(map, -1, count);
            values.forEach((value, i) => {
                expect(map.get(value)).toBeUndefined();
                expect(map.set(value, i)).toBe(false);
            });

            values.forEach((value, i) => {
                expect(map.get(value)).toBe(i);
                expect(map.set(value, i)).toBe(true);
            });
        }
    });

    test.for([0, 100])("treats 0 and -0 as the same value with %d other entries", (count) => {
        const map = new ValueMap<string>();
        fill(map, "", count);
        map.set(-0, "zero");

        expect(map.get(0)).toBe("zero");
    });

    test.for([7, 7.5, "7"])("stores %p under an unpredictable key once the map is large", (value) => {
        const keysIn = (count: number, number: number) => {
            random.mockReturnValue(number);
            const map = new ValueMap<number>();
            map.set(value, 1);
            fill(map, 1, count);
            const { entries, decimals } = map as unknown as Record<string, Map<unknown, number>>;
            return [...entries.keys(), ...decimals.keys()].filter((key) => !String(key).startsWith("filler"));
        };

        expect(keysIn(10, 0.1)).toContain(value);
        expect(keysIn(100, 0.1)).not.toContain(value);
        if (typeof value === "number") expect(keysIn(100, 0.1)).not.toEqual(keysIn(100, 0.6));
    });
});

test("diff does not depend on the random number", () => {
    const rows = (key: string): Json => Array.from({ length: 90 }, (_, i) => ({ [key]: i % 3 ? i / 4 : `${i}` }));
    const flags = (prefix: string): Json =>
        Object.fromEntries(values.slice(0, 15).map((value, i) => [`${prefix}${i}`, value as number]));
    const from: Json = {
        rows: rows("old"),
        flags: flags("a"),
    };
    const to: Json = { rows: rows("new"), flags: flags("b") };
    const patches = [0, 0.3, 0.9].map((number) => {
        random.mockReturnValue(number);
        return diff(from, to);
    });

    expect(patches[1]).toEqual(patches[0]);
    expect(patches[2]).toEqual(patches[0]);
    expect(apply(from, patches[0])).toEqual(to);
});

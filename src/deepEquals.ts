import type { Json, JsonObject, MaybeReadonly } from "./types";
import { hasOwn } from "./utils";

export function deepEquals(a: MaybeReadonly<Json | undefined>, b: MaybeReadonly<Json | undefined>): boolean {
    if (a === b) return true;
    if (a === undefined || b === undefined) return false;
    return equalRecursive(a, b, undefined);
}

export type Differences = { differences?: Map<unknown, unknown> | undefined };

export function deepEqualsOnce(
    a: MaybeReadonly<Json | undefined>,
    b: MaybeReadonly<Json | undefined>,
    found: Differences,
): boolean {
    if (a === b) return true;
    if (a === undefined || b === undefined) return false;
    if (found.differences !== undefined && found.differences.get(a) === b) return false;
    return equalRecursive(a, b, found);
}

function recordDifference(x: unknown, y: unknown, found: Differences | undefined, isElement: boolean): false {
    if (found !== undefined && typeof x === "object") {
        if (isElement) found.differences ??= new Map();
        found.differences?.set(x, y);
    }
    return false;
}

function equalRecursive(a: MaybeReadonly<Json>, b: MaybeReadonly<Json>, found: Differences | undefined): boolean {
    if (a === b) return true;
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;

    try {
        if (Array.isArray(a)) {
            if (!Array.isArray(b) || a.length !== b.length) return false;

            for (let i = 0, l = a.length; i < l; i++) {
                const x = a[i];
                const y = b[i];
                if (x !== y && (typeof x !== "object" || !equalRecursive(x, y, found)))
                    return recordDifference(x, y, found, true);
            }

            return true;
        }

        if (Array.isArray(b)) return false;
        return equalMembers(a as MaybeReadonly<JsonObject>, b as MaybeReadonly<JsonObject>, found);
    } catch (e) {
        if (e instanceof RangeError) return equalIterative(a, b);
        throw e;
    }
}

const FOR_IN_MAX_KEYS = 128;

function equalMembers(
    a: MaybeReadonly<JsonObject>,
    b: MaybeReadonly<JsonObject>,
    found: Differences | undefined,
): boolean {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    const numKeys = bKeys.length;
    if (aKeys.length !== numKeys) return false;

    let i = 0;
    if (numKeys <= FOR_IN_MAX_KEYS) {
        for (const key in b) {
            if (key !== aKeys[i]) break;
            i++;
            const x = a[key];
            const y = b[key];
            if (x !== y && (typeof x !== "object" || !equalRecursive(x, y, found)))
                return recordDifference(x, y, found, false);
        }
    }

    for (; i < numKeys; i++) {
        const key = bKeys[i];
        if (key !== aKeys[i] && !hasOwn(a, key)) return false;
        const x = a[key];
        const y = b[key];
        if (x !== y && (typeof x !== "object" || !equalRecursive(x, y, found)))
            return recordDifference(x, y, found, false);
    }

    return true;
}

function equalIterative(a: MaybeReadonly<Json>, b: MaybeReadonly<Json>): boolean {
    const stack = [[a, b]];
    for (let pair = stack.pop(); pair !== undefined; pair = stack.pop()) {
        const [x, y] = pair;
        if (x === y) continue;
        if (typeof x !== "object" || typeof y !== "object" || x === null || y === null) return false;

        const keys = Object.keys(y);
        if (Array.isArray(x) !== Array.isArray(y) || Object.keys(x).length !== keys.length) return false;
        for (const key of keys) {
            if (!hasOwn(x, key)) return false;
            stack.push([x[key as never], y[key as never]]);
        }
    }
    return true;
}

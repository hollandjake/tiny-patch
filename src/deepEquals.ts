import type { Json, JsonObject, MaybeReadonly } from "./types";
import { hasOwn } from "./utils";

export function deepEquals(a: MaybeReadonly<Json | undefined>, b: MaybeReadonly<Json | undefined>): boolean {
    if (a === undefined || b === undefined) return a === b;
    return equalRecursive(a, b, undefined);
}

export type Differences = { differences?: Map<unknown, unknown> | undefined };

export function deepEqualsOnce(
    a: MaybeReadonly<Json | undefined>,
    b: MaybeReadonly<Json | undefined>,
    found: Differences,
): boolean {
    if (a === undefined || b === undefined) return a === b;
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

    const aType = typeof a;
    if (aType !== typeof b) return false;

    switch (aType) {
        case "object": {
            if (a === null || b === null) return false;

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

                const aObject = a as MaybeReadonly<JsonObject>;
                const bObject = b as MaybeReadonly<JsonObject>;
                const aKeys = Object.keys(aObject);
                const bKeys = Object.keys(bObject);
                if (aKeys.length !== bKeys.length) return false;

                let isSameOrder = true;
                for (let i = 0, l = bKeys.length; i < l; i++) {
                    const key = bKeys[i];
                    isSameOrder = isSameOrder && key === aKeys[i];
                    if (!isSameOrder && !hasOwn(aObject, key)) return false;
                    const x = aObject[key];
                    const y = bObject[key];
                    if (x !== y && (typeof x !== "object" || !equalRecursive(x, y, found)))
                        return recordDifference(x, y, found, false);
                }

                return true;
            } catch (e) {
                if (e instanceof RangeError) return equalIterative(a, b);
                throw e;
            }
        }
        default:
            return false;
    }
}

function equalIterative(a: MaybeReadonly<Json>, b: MaybeReadonly<Json>): boolean {
    const stack: [MaybeReadonly<Json>, MaybeReadonly<Json>][] = [[a, b]];

    for (let pair = stack.pop(); pair !== undefined; pair = stack.pop()) {
        const [x, y] = pair;
        if (x === y) continue;

        const xType = typeof x;
        if (xType !== typeof y) return false;

        switch (xType) {
            case "object": {
                if (x === null || y === null) return false;

                if (Array.isArray(x)) {
                    if (!Array.isArray(y) || x.length !== y.length) return false;

                    for (let i = 0, l = x.length; i < l; i++) {
                        stack.push([x[i], y[i]]);
                    }

                    break;
                }

                if (Array.isArray(y)) return false;

                const yKeys = Object.keys(y as object);
                const yLength = yKeys.length;
                if (Object.keys(x as object).length !== yLength) {
                    return false;
                }

                for (let i = 0, k = yKeys[i]; i < yLength; i++, k = yKeys[i]) {
                    if (!hasOwn(x as object, k)) return false;
                    stack.push([x[k as never], (y as object)[k as keyof typeof y]]);
                }

                break;
            }
            default:
                return false;
        }
    }

    return true;
}

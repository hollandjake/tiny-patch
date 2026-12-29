import type { Json, MaybeReadonly } from "./types";
import { hasOwn } from "./utils";

export function deepEquals(a: MaybeReadonly<Json | undefined>, b: MaybeReadonly<Json | undefined>): boolean {
    if (a === undefined || b === undefined) return a === b;
    return equalRecursive(a, b);
}

function equalRecursive(a: MaybeReadonly<Json>, b: MaybeReadonly<Json>): boolean {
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
                        if (!equalRecursive(a[i], b[i])) return false;
                    }

                    return true;
                }

                if (Array.isArray(b)) return false;

                const bKeys = Object.keys(b as object);
                const bLength = bKeys.length;
                if (Object.keys(a).length !== bLength) return false;

                for (let i = 0; i < bLength; i++) {
                    const k = bKeys[i] as string;
                    if (!hasOwn(a as object, k)) return false;
                    if (!equalRecursive((a as object)[k as never], (b as object)[k as keyof typeof b])) {
                        return false;
                    }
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

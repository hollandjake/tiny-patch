import type { DeepMutable, DeepReadonly, Json, JsonArray, JsonObject } from "./types";
import { hasInheritedKeys, setOwn } from "./utils";

export function deepClone<T extends DeepReadonly<Json> | undefined>(val: T): DeepMutable<T>;
export function deepClone<T extends Json | undefined>(val: DeepReadonly<T>): DeepMutable<T>;
export function deepClone<T extends Json | undefined>(val: T): DeepMutable<T> {
    if (typeof val !== "object" || val === null) return val as DeepMutable<T>;
    if (hasInheritedKeys()) return cloneIterative(val) as DeepMutable<T>;
    return cloneRecursive(val) as DeepMutable<T>;
}

function cloneRecursive<T extends Json>(val: T): T {
    if (typeof val !== "object" || val === null) return val;
    try {
        if (Array.isArray(val)) {
            const length = val.length;
            const first = val[0];
            if (first !== null && typeof first === "object") {
                const out: JsonArray = [cloneRecursive(first)];
                for (let i = 1; i < length; i++) {
                    const value = val[i];
                    if (value !== null && typeof value === "object") out[i] = cloneRecursive(value);
                    else if (value !== undefined || i in val) out[i] = value;
                }
                if (out.length !== length) out.length = length;
                return out as T;
            }

            const out: JsonArray = val.slice();
            for (let i = 1; i < length; i++) {
                const value = out[i];
                if (value !== null && typeof value === "object") out[i] = cloneRecursive(value);
            }
            return out as T;
        }

        const out: JsonObject = {};
        for (const key in val) {
            const value = val[key];
            const cloned = value !== null && typeof value === "object" ? cloneRecursive(value) : value;
            if (key === "__proto__") setOwn(out, key, cloned);
            else out[key] = cloned;
        }
        return out as T;
    } catch (e) {
        if (e instanceof RangeError) return cloneIterative(val);
        throw e;
    }
}

function cloneIterative<T extends Json>(val: T): T {
    const root = createTarget(val as JsonObject | JsonArray);
    const stack = [[val as JsonObject, root]];
    for (let pair = stack.pop(); pair !== undefined; pair = stack.pop()) {
        const [source, target] = pair;
        for (const key of Object.keys(source)) {
            let value = source[key];
            if (value !== null && typeof value === "object") {
                const copy = createTarget(value);
                stack.push([value as JsonObject, copy]);
                value = copy;
            }
            setOwn(target, key, value);
        }
    }
    return root as T;
}

function createTarget(source: JsonObject | JsonArray): JsonObject {
    return (Array.isArray(source) ? source.slice() : {}) as JsonObject;
}

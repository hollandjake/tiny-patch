import type { DeepMutable, DeepReadonly, Json, JsonArray, JsonObject } from "./types";
import { setOwn } from "./utils";

export function deepClone<T extends DeepReadonly<Json> | undefined>(val: T): DeepMutable<T>;
export function deepClone<T extends Json | undefined>(val: DeepReadonly<T>): DeepMutable<T>;
export function deepClone<T extends Json | undefined>(val: T): DeepMutable<T> {
    if (val === undefined) return val as DeepMutable<T>;
    return cloneRecursive(val) as DeepMutable<T>;
}

function cloneRecursive<T extends Json>(val: T): T {
    if (typeof val !== "object" || val === null) return val;
    try {
        if (Array.isArray(val)) {
            const out: JsonArray = val.slice();
            for (let i = 0, l = out.length; i < l; i++) {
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

type Frame =
    | [source: JsonArray, target: JsonArray, keys: undefined, index: number]
    | [source: JsonObject, target: JsonObject, keys: string[], index: number];

function pushFrame(stack: Frame[], value: JsonObject | JsonArray): JsonObject | JsonArray {
    if (Array.isArray(value)) {
        const target: JsonArray = [];
        stack.push([value, target, undefined, 0]);
        return target;
    }
    const target: JsonObject = {};
    stack.push([value, target, Object.keys(value), 0]);
    return target;
}

function cloneIterative<T extends Json>(val: T): T {
    const stack: Frame[] = [];
    const root = pushFrame(stack, val as JsonObject | JsonArray);

    while (stack.length > 0) {
        const current = stack[stack.length - 1];
        const keys = current[2];
        const index = current[3];

        if (keys === undefined) {
            const source = current[0];
            if (index >= source.length) {
                stack.pop();
                continue;
            }

            const value = source[index];
            current[3]++;

            if (value !== null && typeof value === "object") {
                current[1][index] = pushFrame(stack, value);
            } else {
                current[1][index] = value;
            }
        } else {
            if (index >= keys.length) {
                stack.pop();
                continue;
            }

            const key = keys[index];
            current[3]++;

            const value = current[0][key];
            if (value !== null && typeof value === "object") {
                setOwn(current[1], key, pushFrame(stack, value));
            } else {
                setOwn(current[1], key, value);
            }
        }
    }

    return root as T;
}

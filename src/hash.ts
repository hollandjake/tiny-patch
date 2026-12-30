import type { Json, JsonArray, JsonObject } from "./types";
import { hasInheritedKeys } from "./utils";

const NULL_TAG = 1;
const FALSE_TAG = 2;
const TRUE_TAG = 3;
const NUMBER_TAG = 4;
const STRING_TAG = 5;
const ARRAY_TAG = 6;
const OBJECT_TAG = 7;

function mix(h: number, x: number): number {
    return ((h << 5) + h) ^ x;
}

function mixString(h: number, s: string): number {
    for (let i = 0, l = s.length; i < l; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
    return h;
}

const numBuf = new ArrayBuffer(8);
export const numAsFloat = new Float64Array(numBuf);
export const numAsInt = new Int32Array(numBuf);

function hashNumber(h: number, val: number): number {
    numAsFloat[0] = val + 0;
    h = Math.imul(mix(h, NUMBER_TAG) ^ (numAsInt[0] as number), 0x9e3779b1) ^ (numAsInt[1] as number);
    return Math.imul(h ^ (h >>> 15), 0x85ebca6b);
}

function addPair(sum: number, pairHash: number): number {
    const h = Math.imul(pairHash ^ (pairHash >>> 15), 0x85ebca6b);
    return (sum + (h ^ (h >>> 13))) | 0;
}

function hashPrimitive(h: number, val: Json): number {
    if (val === null) return mix(h, NULL_TAG);
    switch (typeof val) {
        case "boolean":
            return mix(h, val ? TRUE_TAG : FALSE_TAG);
        case "number":
            return hashNumber(h, val);
        default:
            return mixString(mix(h, STRING_TAG), val as string);
    }
}

/**
 * Hashes a JSON value by its content. Equal values always hash the same, whatever the order of their object keys.
 */
export function hash(val: unknown): number {
    const isContainer = typeof val === "object" && val !== null;
    if (isContainer && hasInheritedKeys()) return hashIterative(val as JsonArray | JsonObject, 5381) >>> 0;
    return hashRecursive(val as Json, 5381) >>> 0;
}

function hashRecursive(val: Json, h: number): number {
    if (val === null) return mix(h, NULL_TAG);

    switch (typeof val) {
        case "boolean":
            return mix(h, val ? TRUE_TAG : FALSE_TAG);
        case "number":
            return hashNumber(h, val);
        case "string":
            return mixString(mix(h, STRING_TAG), val);
        default:
            try {
                if (Array.isArray(val)) {
                    let runningHash = mix(h, ARRAY_TAG);
                    for (let i = 0, l = val.length; i < l; i++)
                        runningHash = hashRecursive(val[i] as Json, runningHash);
                    return mix(runningHash, ARRAY_TAG);
                }

                let sum = 0;
                for (const k in val) {
                    sum = addPair(sum, hashRecursive((val as JsonObject)[k], mixString(5381, k)));
                }
                return mix(h, mix(sum, OBJECT_TAG));
            } catch (e) {
                if (e instanceof RangeError) return hashIterative(val as JsonArray | JsonObject, h);
                throw e;
            }
    }
}

type Frame = {
    val: JsonArray | JsonObject;
    keys: string[] | undefined;
    index: number;
    seed: number;
    running: number;
};

function createFrame(val: JsonArray | JsonObject, seed: number): Frame {
    return Array.isArray(val)
        ? { val, keys: undefined, index: 0, seed, running: mix(seed, ARRAY_TAG) }
        : { val, keys: Object.keys(val), index: 0, seed, running: 0 };
}

function hashIterative(root: JsonArray | JsonObject, rootSeed: number): number {
    const stack = [createFrame(root, rootSeed)];
    while (true) {
        const frame = stack[stack.length - 1];
        const { val, keys } = frame;
        let result: number;
        if (frame.index < (keys ?? (val as JsonArray)).length) {
            const key = keys === undefined ? frame.index : keys[frame.index];
            const seed = keys === undefined ? frame.running : mixString(5381, key as string);
            const child = val[key as never] as Json;
            frame.index++;
            if (child !== null && typeof child === "object") {
                stack.push(createFrame(child, seed));
                continue;
            }
            result = hashPrimitive(seed, child);
        } else {
            result =
                keys === undefined ? mix(frame.running, ARRAY_TAG) : mix(frame.seed, mix(frame.running, OBJECT_TAG));
            stack.pop();
            if (stack.length === 0) return result;
        }
        const parent = stack[stack.length - 1];
        parent.running = parent.keys === undefined ? result : addPair(parent.running, result);
    }
}

function hashPart(h: number, val: Json, cache: HashCache | undefined): number {
    if (typeof val === "number") return hashNumber(h, val);
    if (typeof val === "string") return mixString(mix(h, STRING_TAG), val);
    if (val === null || typeof val !== "object") return hashPrimitive(h, val);
    const nested = (cache === undefined ? undefined : cache.get(val)) ?? hashContainer(val, cache);
    const scrambled = Math.imul(nested ^ (nested >>> 15), 0x9e3779b1);
    return Math.imul(mix(h, scrambled) ^ (scrambled >>> 13), 0x85ebca6b);
}

function hashContainer(val: JsonArray | JsonObject, cache: HashCache | undefined): number {
    let h: number;
    if (Array.isArray(val)) {
        h = mix(5381, ARRAY_TAG);
        for (let i = 0, l = val.length; i < l; i++) h = hashPart(h, val[i] as Json, cache);
        h = mix(h, ARRAY_TAG);
    } else {
        let sum = 0;
        for (const k in val) sum = addPair(sum, hashPart(mixString(5381, k), val[k] as Json, cache));
        h = mix(sum, OBJECT_TAG);
    }
    if (cache !== undefined) cache.set(val, h);
    return h;
}

function hashDeepest(root: JsonArray | JsonObject, cache: HashCache): number {
    const stack: (JsonArray | JsonObject)[] = [root];
    while (true) {
        const val = stack[stack.length - 1];
        const size = stack.length;
        let h = cache.get(val);
        if (h === undefined) {
            for (const child of Array.isArray(val) ? val : Object.values(val)) {
                if (child !== null && typeof child === "object" && !cache.has(child)) stack.push(child);
            }
            if (stack.length > size) continue;
            h = hashContainer(val, cache);
        }
        stack.pop();
        if (stack.length === 0) return h;
    }
}

export type HashCache = WeakMap<object, number>;

export type HashFn = (val: Json) => number;

export interface LazyHashContext {
    hash: HashFn;
    cache: HashCache | undefined;
    arrayDepth?: number | undefined;
    differences?: Map<unknown, unknown> | undefined;
}

export interface HashContext extends LazyHashContext {
    cache: HashCache;
}

export function cachedHash<T>(value: T, ctx: LazyHashContext): number {
    if (value === null || typeof value !== "object") return ctx.hash(value as Json);
    ctx.cache ??= new WeakMap();
    let h = ctx.cache.get(value as object);
    if (h === undefined) {
        h =
            ctx.arrayDepth === undefined
                ? ctx.hash(value as Json)
                : hashOnce(value as JsonArray | JsonObject, ctx.arrayDepth, ctx.cache);
        ctx.cache.set(value as object, h);
    }
    return h;
}

const UNCACHED_ARRAY_DEPTH = 3;

function hashOnce(val: JsonArray | JsonObject, arrayDepth: number, cache: HashCache): number {
    try {
        return hashContainer(val, arrayDepth > UNCACHED_ARRAY_DEPTH ? cache : undefined);
    } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        return hashDeepest(val, cache);
    }
}

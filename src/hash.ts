import type { Json, JsonArray, JsonObject } from "./types";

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

type ArrayFrame = [kind: 0, array: JsonArray, nextIndex: number, runningHash: number];
type ObjectFrame = [kind: 1, object: JsonObject, keys: string[], nextIndex: number, seed: number, sum: number];
type Frame = ArrayFrame | ObjectFrame;

function pushFrame(stack: Frame[], val: JsonArray | JsonObject, seed: number): void {
    if (Array.isArray(val)) {
        stack.push([0, val, 0, mix(seed, ARRAY_TAG)]);
    } else {
        stack.push([1, val, Object.keys(val), 0, seed, 0]);
    }
}

function foldIntoParent(parent: Frame, childHash: number): void {
    if (parent[0] === 0) parent[3] = childHash;
    else parent[5] = addPair(parent[5], childHash);
}

function hashIterative(root: JsonArray | JsonObject, seed: number): number {
    const stack: Frame[] = [];
    pushFrame(stack, root, seed);

    while (true) {
        const frame = stack[stack.length - 1];

        if (frame[0] === 0) {
            const arr = frame[1];
            const index = frame[2];
            if (index < arr.length) {
                const child = arr[index] as Json;
                frame[2] = index + 1;
                if (child === null || typeof child !== "object") frame[3] = hashPrimitive(frame[3], child);
                else pushFrame(stack, child, frame[3]);
                continue;
            }

            const result = mix(frame[3], ARRAY_TAG);
            stack.pop();
            if (stack.length === 0) return result;
            foldIntoParent(stack[stack.length - 1] as Frame, result);
            continue;
        }

        const obj = frame[1];
        const keys = frame[2];
        const index = frame[3];
        if (index < keys.length) {
            const key = keys[index] as string;
            frame[3] = index + 1;
            const value = obj[key] as Json;
            const pairSeed = mixString(5381, key);
            if (value === null || typeof value !== "object")
                frame[5] = addPair(frame[5], hashPrimitive(pairSeed, value));
            else pushFrame(stack, value, pairSeed);
            continue;
        }

        const result = mix(frame[4], mix(frame[5], OBJECT_TAG));
        stack.pop();
        if (stack.length === 0) return result;
        foldIntoParent(stack[stack.length - 1] as Frame, result);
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

export type HashedValue<T> = { hash: number; index: number; value: T };

export type HashCache = WeakMap<object, number>;

export type HashFn = (val: Json) => number;

export interface HashContext {
    hash: HashFn;
    cache: HashCache;
    arrayDepth?: number | undefined;
    differences?: Map<unknown, unknown> | undefined;
}

export function cachedHash<T>(value: T, ctx: HashContext): number {
    if (value === null || typeof value !== "object") return ctx.hash(value as Json);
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

const INSERTION_SORT_THRESHOLD = 32;
const MAX_PACKED_LENGTH = 2 ** 21;

function sortPacked(packed: Float64Array): void {
    const n = packed.length;
    if (n > INSERTION_SORT_THRESHOLD) {
        packed.sort();
        return;
    }
    for (let i = 1; i < n; i++) {
        const cur = packed[i] as number;
        let j = i - 1;
        while (j >= 0 && (packed[j] as number) > cur) {
            packed[j + 1] = packed[j] as number;
            j--;
        }
        packed[j + 1] = cur;
    }
}

export function sortedHashArray<T>(a: readonly T[], ctx: HashContext, matches?: Int32Array): HashedValue<T>[] {
    if (a.length > MAX_PACKED_LENGTH) {
        return a
            .map((value, index) => ({ value, index, hash: cachedHash(value, ctx) >>> 0 }))
            .filter(({ index }) => matches === undefined || matches[index] === -1)
            .sort((x, y) => x.hash - y.hash);
    }

    let n = 0;
    let packed = new Float64Array(a.length);
    for (let i = 0, l = a.length; i < l; i++) {
        if (matches === undefined || matches[i] === -1)
            packed[n++] = (cachedHash(a[i] as T, ctx) >>> 0) * MAX_PACKED_LENGTH + i;
    }
    if (n < packed.length) packed = packed.subarray(0, n);
    sortPacked(packed);

    const out: HashedValue<T>[] = new Array(n);
    for (let i = 0; i < n; i++) {
        const entry = packed[i] as number;
        const hash = Math.floor(entry / MAX_PACKED_LENGTH);
        const index = entry - hash * MAX_PACKED_LENGTH;
        out[i] = { value: a[index] as T, index, hash };
    }
    return out;
}

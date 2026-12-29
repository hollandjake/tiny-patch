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
    for (let i = 0, l = s.length; i < l; i++) h = mix(h, s.charCodeAt(i));
    return h;
}

const numBuf = new ArrayBuffer(8);
const numAsFloat = new Float64Array(numBuf);
const numAsInt = new Int32Array(numBuf);

function hashNumber(h: number, val: number): number {
    numAsFloat[0] = val === 0 ? 0 : val;
    h = mix(h, NUMBER_TAG);
    h = mix(h, numAsInt[0] as number);
    return mix(h, numAsInt[1] as number);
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
                    return runningHash;
                }

                let acc = 0;
                for (const k in val) {
                    acc ^= hashRecursive((val as JsonObject)[k], mixString(5381, k));
                }
                return mix(h, mix(acc, OBJECT_TAG));
            } catch (e) {
                if (e instanceof RangeError) return hashIterative(val as JsonArray | JsonObject, h);
                throw e;
            }
    }
}

type ArrayFrame = [kind: 0, array: JsonArray, nextIndex: number, runningHash: number];
type ObjectFrame = [
    kind: 1,
    object: JsonObject,
    keys: string[],
    nextIndex: number,
    seed: number,
    xorAccumulator: number,
];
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
    else parent[5] ^= childHash;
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

            const result = frame[3];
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
            if (value === null || typeof value !== "object") frame[5] ^= hashPrimitive(pairSeed, value);
            else pushFrame(stack, value, pairSeed);
            continue;
        }

        const result = mix(frame[4], mix(frame[5], OBJECT_TAG));
        stack.pop();
        if (stack.length === 0) return result;
        foldIntoParent(stack[stack.length - 1] as Frame, result);
    }
}

export type HashedValue<T> = { hash: number; index: number; value: T };

export type HashCache = WeakMap<object, number>;

export type HashFn = (val: Json) => number;

export interface HashContext {
    hash: HashFn;
    cache: HashCache;
    differences?: Map<unknown, unknown> | undefined;
}

export function cachedHash<T>(value: T, ctx: HashContext): number {
    if (value === null || typeof value !== "object") return ctx.hash(value as Json);
    let h = ctx.cache.get(value as object);
    if (h === undefined) {
        h = ctx.hash(value as Json);
        ctx.cache.set(value as object, h);
    }
    return h;
}

const INSERTION_SORT_THRESHOLD = 128;

function insertionSortIndices(hashes: Uint32Array, n: number, indices: number[]): void {
    for (let i = 1; i < n; i++) {
        const cur = indices[i] as number;
        const curHash = hashes[cur] as number;
        let j = i - 1;
        while (j >= 0 && (hashes[indices[j] as number] as number) > curHash) {
            indices[j + 1] = indices[j] as number;
            j--;
        }
        indices[j + 1] = cur;
    }
}

export function sortedHashArray<T>(a: readonly T[], ctx: HashContext): HashedValue<T>[] {
    const n = a.length;
    const hashes = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
        hashes[i] = cachedHash(a[i] as T, ctx);
    }

    const indices: number[] = new Array(n);
    for (let i = 0; i < n; i++) indices[i] = i;
    if (n <= INSERTION_SORT_THRESHOLD) {
        insertionSortIndices(hashes, n, indices);
    } else {
        indices.sort((x, y) => (hashes[x] as number) - (hashes[y] as number));
    }

    const out: HashedValue<T>[] = new Array(n);
    for (let i = 0; i < n; i++) {
        const idx = indices[i] as number;
        out[i] = { value: a[idx] as T, index: idx, hash: hashes[idx] as number };
    }
    return out;
}

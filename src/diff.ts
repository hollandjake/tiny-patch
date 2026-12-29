import { deepClone } from "./deepClone";
import { deepEquals, deepEqualsOnce } from "./deepEquals";
import type { HashContext, HashedValue, HashFn } from "./hash";
import { cachedHash, hash, sortedHashArray } from "./hash";
import { type Maxi, type Mini, minify } from "./patch";
import { encodeSegment } from "./pointer";
import type { Json, JsonArray, JsonObject, MaybeReadonly } from "./types";
import { hasOwn } from "./utils";

export interface DiffOptions {
    /**
     * Decides which array elements and object values count as the same one. The default compares full
     * content. To match by identity instead, hash only what identifies a value:
     *
     * ```ts
     * const byId = (val: Json) =>
     *     val !== null && typeof val === "object" && !Array.isArray(val) && "id" in val ? hash(val.id) : hash(val);
     *
     * diff(oldJson, newJson, { hash: byId });
     * ```
     *
     * It receives every kind of value, including `null`, and must return the same number for equal values.
     * Values that share a hash but differ in content are matched, and their differences are added to the patch.
     */
    hash?: HashFn;

    transform?: "minify" | "maximize";
}

export function diff(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    options: DiffOptions & { transform: "minify" },
): Mini.Patch;
export function diff(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    options: DiffOptions & { transform: "maximize" },
): Maxi.Patch;
export function diff(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    options?: DiffOptions,
): Maxi.Patch;
export function diff(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    options?: DiffOptions,
): Maxi.Patch | Mini.Patch {
    const hashCtx: HashContext = { hash: options?.hash ?? hash, cache: new WeakMap(), differences: undefined };

    const unchanged: Unchanged = {
        paths: [],
        hashes: [],
        values: [],
        roots: [oldJson, newJson],
        arrays: [],
        lookups: 0,
        firstByHash: undefined,
        indexed: 0,
        removed: undefined,
        patchIndexes: undefined,
        editedCopies: undefined,
    };
    const pendingPatch: PendingOp[] = [];
    generateDiff(oldJson, newJson, unchanged, pendingPatch, "", hashCtx);

    let kept = 0;
    for (let i = 0, l = pendingPatch.length; i < l; i++) {
        const patch = pendingPatch[i] as PendingOp;
        if (patch === MOVED) continue;
        pendingPatch[kept++] = patch.op === "remove" ? { op: "remove", path: patch.path } : patch;
    }
    if (kept < pendingPatch.length) pendingPatch.length = kept;

    const patch = pendingPatch as Maxi.Patch;

    switch (options?.transform) {
        case "minify":
            return minify(patch);
        default:
            return patch;
    }
}

function recordUnchanged(
    unchanged: UnchangedList,
    hashValue: number,
    path: string,
    jsonValue: MaybeReadonly<Json>,
): void {
    unchanged.paths.push(path);
    unchanged.hashes.push(hashValue);
    unchanged.values.push(jsonValue);
}

const UNCHANGED_SCAN_LOOKUPS = 64;

type UnchangedMatch = { path: string; value: MaybeReadonly<Json> };

function findUnchanged(unchanged: Unchanged, hashValue: number): UnchangedMatch | undefined {
    const hashes = unchanged.hashes;
    let i: number | undefined;

    if (unchanged.lookups < UNCHANGED_SCAN_LOOKUPS) {
        unchanged.lookups++;
        i = hashes.indexOf(hashValue);
    } else {
        if (unchanged.firstByHash === undefined) unchanged.firstByHash = new Map();
        const firstByHash = unchanged.firstByHash;
        for (; unchanged.indexed < hashes.length; unchanged.indexed++) {
            const h = hashes[unchanged.indexed] as number;
            if (!firstByHash.has(h)) firstByHash.set(h, unchanged.indexed);
        }
        i = Number.isNaN(hashValue) ? undefined : firstByHash.get(hashValue);
    }

    if (i === undefined || i === -1) return undefined;
    return { path: unchanged.paths[i] as string, value: unchanged.values[i] as MaybeReadonly<Json> };
}

function recordUnchangedArrays(unchanged: Unchanged, hashCtx: HashContext): void {
    if (unchanged.arrays.length === 0) return;

    for (const { path, values, changed } of unchanged.arrays) {
        for (let i = 0, l = values.length; i < l; i++) {
            if (!changed.includes(i))
                recordUnchanged(unchanged, cachedHash(values[i], hashCtx), `${path}/${i}`, values[i]);
        }
    }
    unchanged.arrays = [];
}

function gatherUnchanged(unchanged: Unchanged, hashCtx: HashContext): void {
    if (unchanged.roots === undefined) return;

    const gathered: UnchangedList = { paths: [], hashes: [], values: [] };
    generateUnchanged(unchanged.roots[0], unchanged.roots[1], gathered, "", hashCtx);

    const { paths, hashes, values } = unchanged;
    for (let i = 0, l = paths.length; i < l; i++) {
        recordUnchanged(gathered, hashes[i] as number, paths[i] as string, values[i] as MaybeReadonly<Json>);
    }

    unchanged.paths = gathered.paths;
    unchanged.hashes = gathered.hashes;
    unchanged.values = gathered.values;
    unchanged.roots = undefined;
}

function generateUnchanged(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    unchanged: UnchangedList,
    path: string,
    hashCtx: HashContext,
): void {
    if (deepEqualsOnce(oldJson, newJson, hashCtx)) {
        recordUnchanged(unchanged, cachedHash(newJson, hashCtx), path, newJson as MaybeReadonly<Json>);
        return;
    }

    if (typeof oldJson !== typeof newJson) return;

    if (Array.isArray(oldJson) || Array.isArray(newJson)) return;

    if (typeof oldJson === "object" && oldJson !== null && typeof newJson === "object" && newJson !== null) {
        try {
            generateUnchangedObject(
                oldJson as MaybeReadonly<JsonObject>,
                newJson as MaybeReadonly<JsonObject>,
                unchanged,
                path,
                hashCtx,
            );
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
        }
    }
}

function generateUnchangedObject(
    oldJson: MaybeReadonly<JsonObject>,
    newJson: MaybeReadonly<JsonObject>,
    unchanged: UnchangedList,
    path: string,
    hashCtx: HashContext,
): void {
    if (path !== "") hashCtx.differences ??= new Map();
    const oldKeys = Object.keys(oldJson);
    for (let i = 0, l = oldKeys.length; i < l; i++) {
        const key = oldKeys[i] as string;
        if (hasOwn(newJson, key)) {
            generateUnchanged(oldJson[key], newJson[key], unchanged, `${path}/${encodeSegment(key)}`, hashCtx);
        }
    }
}

function generateDiff(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    unchanged: Unchanged,
    patches: PendingOp[],
    path: string,
    hashCtx: HashContext,
): void {
    if (oldJson === newJson) return;

    const isOldArray = Array.isArray(oldJson);
    const isNewArray = Array.isArray(newJson);

    if (isOldArray && isNewArray) {
        try {
            generateArrayDiff(oldJson, newJson, unchanged, patches, path, hashCtx);
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            generateDeepFallback(oldJson, newJson, patches, path);
        }
        return;
    }

    if (
        !isOldArray &&
        !isNewArray &&
        typeof oldJson === "object" &&
        oldJson !== null &&
        typeof newJson === "object" &&
        newJson !== null
    ) {
        try {
            generateObjectDiff(
                oldJson as MaybeReadonly<JsonObject>,
                newJson as MaybeReadonly<JsonObject>,
                unchanged,
                patches,
                path,
                hashCtx,
            );
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            generateDeepFallback(oldJson, newJson, patches, path);
        }
        return;
    }

    generateValueDiff(oldJson, newJson, patches, path);
}

function generateDeepFallback(
    oldJson: MaybeReadonly<Json>,
    newJson: MaybeReadonly<Json>,
    patches: PendingOp[],
    path: string,
): void {
    if (!deepEquals(oldJson, newJson)) patches.push({ op: "replace", path, value: deepClone<Json>(newJson) });
}

function generateValueDiff(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    patches: PendingOp[],
    path: string,
): void {
    if (newJson !== oldJson) patches.push({ op: "replace", path, value: deepClone<Json>(newJson as Json) });
}

function generateObjectDiff(
    oldJson: MaybeReadonly<JsonObject>,
    newJson: MaybeReadonly<JsonObject>,
    unchanged: Unchanged,
    patches: PendingOp[],
    path: string,
    hashCtx: HashContext,
): void {
    const oldKeys = Object.keys(oldJson);
    const newKeys = Object.keys(newJson);
    let removed = false;

    for (let i = oldKeys.length - 1; i >= 0; i--) {
        const oldKey = oldKeys[i] as string;
        const oldValue = oldJson[oldKey];

        if (hasOwn(newJson, oldKey)) {
            const newValue = newJson[oldKey];
            if (oldValue === newValue) continue;
            generateDiff(oldValue, newValue, unchanged, patches, `${path}/${encodeSegment(oldKey)}`, hashCtx);
        } else {
            removed = true;
            if (unchanged.removed === undefined) unchanged.removed = new Set();
            unchanged.removed.add(oldValue);
            patches.push({ op: "remove", path: `${path}/${encodeSegment(oldKey)}`, value: oldValue });
        }
    }

    if (!removed && newKeys.length === oldKeys.length) return;

    for (let i = 0, l = newKeys.length; i < l; i++) {
        const newKey = newKeys[i] as string;
        if (hasOwn(oldJson, newKey)) continue;

        const newVal = newJson[newKey];

        gatherUnchanged(unchanged, hashCtx);
        recordUnchangedArrays(unchanged, hashCtx);

        if (unchanged.hashes.length > 0) {
            const match = findUnchanged(unchanged, cachedHash(newVal, hashCtx));
            if (match !== undefined && canCopy(match.value, newVal, unchanged, hashCtx)) {
                const newPath = `${path}/${encodeSegment(newKey)}`;
                patches.push({ op: "copy", path: newPath, from: match.path });
                if (!deepEqualsOnce(match.value, newVal, hashCtx)) {
                    generateDiff(match.value, newVal, unchanged, patches, newPath, hashCtx);
                }
                continue;
            }
        }

        const oldPath = unchanged.removed?.has(newVal) ? takeRemoved(newVal, unchanged, patches) : undefined;
        if (oldPath !== undefined) {
            patches.push({ op: "move", from: oldPath, path: `${path}/${encodeSegment(newKey)}` });
        } else {
            patches.push({ op: "add", path: `${path}/${encodeSegment(newKey)}`, value: deepClone<Json>(newVal) });
        }
    }
}

const MOVED: PendingOp = { op: "remove", path: "" };
const PATCH_SCAN_LENGTH = 32;

function takeRemoved(
    value: MaybeReadonly<Json | undefined>,
    unchanged: Unchanged,
    patches: PendingOp[],
): string | undefined {
    const index = patches.length > PATCH_SCAN_LENGTH ? indexPatch(unchanged, patches) : undefined;
    const position = index === undefined ? findValueInPatch(value, patches) : findIndexedValue(value, patches, index);
    const op = patches[position];
    if (op?.op !== "remove" || !canDelayRemove(position, op.path, patches, index)) return undefined;
    if (index === undefined) patches.splice(position, 1);
    else patches[position] = MOVED;
    return op.path;
}

function indexPatch(unchanged: Unchanged, patches: PendingOp[]): PatchIndex {
    unchanged.patchIndexes ??= new Map();
    const index = unchanged.patchIndexes.get(patches) ?? { indexed: 0, byValue: new Map(), unaffected: new Map() };
    if (index.indexed === 0) unchanged.patchIndexes.set(patches, index);

    for (; index.indexed < patches.length; index.indexed++) {
        const op = patches[index.indexed];
        if (!("value" in op) || Number.isNaN(op.value)) continue;
        const same = index.byValue.get(op.value);
        if (same === undefined) index.byValue.set(op.value, { positions: [index.indexed], next: 0 });
        else same.positions.push(index.indexed);
    }
    return index;
}

function findIndexedValue(value: MaybeReadonly<Json | undefined>, patches: PendingOp[], index: PatchIndex): number {
    const same = index.byValue.get(value);
    if (same === undefined) return -1;
    while (patches[same.positions[same.next]] === MOVED) same.next++;
    return same.positions[same.next] ?? -1;
}

function canCopy(
    source: MaybeReadonly<Json>,
    value: MaybeReadonly<Json>,
    unchanged: Unchanged,
    hashCtx: HashContext,
): boolean {
    if (deepEqualsOnce(source, value, hashCtx)) return true;
    if (hashCtx.hash === hash || unchanged.editedCopies?.has(source)) return false;
    unchanged.editedCopies ??= new Set();
    unchanged.editedCopies.add(source);
    return true;
}

function findValueInPatch(newValue: MaybeReadonly<Json | undefined>, patches: PendingOp[]): number {
    for (let i = 0, l = patches.length; i < l; i++) {
        const p = patches[i];
        if ("value" in p && p.value === newValue) return i;
    }
    return -1;
}

function findAffecting(path: string, patches: PendingOp[], start: number): number {
    for (let i = start, l = patches.length; i < l; i++) {
        if (affectsRemove(patches[i], path)) return i;
    }
    return patches.length;
}

function canDelayRemove(position: number, path: string, patches: PendingOp[], index: PatchIndex | undefined): boolean {
    if (index === undefined) return findAffecting(path, patches, position + 1) === patches.length;

    const parent = path.slice(0, path.lastIndexOf("/"));
    let range = index.unaffected.get(parent);
    if (range === undefined || position >= range.end) {
        range = { start: position + 1, end: position + 1 };
        index.unaffected.set(parent, range);
    }
    range.end = findAffecting(path, patches, range.end);
    if (range.end < patches.length) return false;
    while (range.start > position + 1 && !affectsRemove(patches[range.start - 1], path)) range.start--;
    return range.start <= position + 1;
}

function affectsRemove(op: PendingOp, removedPath: string): boolean {
    return op !== MOVED && (affectsPath(op.path, removedPath) || ("from" in op && affectsPath(op.from, removedPath)));
}

const DIGIT_0 = 48;
const DIGIT_9 = 57;

function affectsPath(path: string, removedPath: string): boolean {
    if (removedPath.startsWith(`${path}/`)) return true;

    const parentEnd = path.lastIndexOf("/") + 1;
    const first = path.charCodeAt(parentEnd);
    return (
        first >= DIGIT_0 &&
        first <= DIGIT_9 &&
        removedPath.startsWith(path.slice(0, parentEnd)) &&
        removedPath.indexOf("/", parentEnd) !== -1
    );
}

function generateArrayDiff(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    unchanged: Unchanged,
    patches: PendingOp[],
    path: string,
    hashCtx: HashContext,
): void {
    if (oldJson.length === 0 && newJson.length === 0) return;

    if (oldJson.length === 0) {
        patches.push({ op: "replace", path, value: deepClone<Json>(newJson) });
        return;
    }

    const shorter = Math.min(oldJson.length, newJson.length);
    let start = 0;
    while (start < shorter && deepEqualsOnce(oldJson[start], newJson[start], hashCtx)) start++;
    if (start === oldJson.length && start === newJson.length) return;

    if (diffFewChanges(oldJson, newJson, start, unchanged, patches, path, hashCtx)) return;

    const arrayPatches = transformArray(oldJson, newJson, unchanged, path, hashCtx);
    for (let i = 0, l = arrayPatches.length; i < l; i++) {
        patches.push(arrayPatches[i] as PendingOp);
    }
}

const MAX_EDITED_ELEMENTS = 8;

function diffFewChanges(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    start: number,
    unchanged: Unchanged,
    patches: PendingOp[],
    path: string,
    hashCtx: HashContext,
): boolean {
    const growth = newJson.length - oldJson.length;
    if (hashCtx.hash !== hash || growth > 1 || growth < -1) return false;

    const changed = [start];
    const oldOffset = growth === 1 ? -1 : 0;
    const newOffset = growth === -1 ? -1 : 0;
    for (let i = start + 1, l = Math.max(oldJson.length, newJson.length); i < l; i++) {
        if (deepEqualsOnce(oldJson[i + oldOffset], newJson[i + newOffset], hashCtx)) continue;
        const areMostEdited = changed.length > 2 + (i - start) / 4;
        if (growth !== 0 || areMostEdited || changed.length === MAX_EDITED_ELEMENTS) return false;
        changed.push(i);
    }

    if (growth === 0 && changed.length > 1) {
        for (const index of changed) {
            for (const other of changed)
                if (other !== index && isSameElement(newJson[other], oldJson[index])) return false;
        }
    }

    for (const index of changed) {
        for (let i = 0, l = newJson.length; i < l; i++) {
            if (i === index) continue;
            if (growth !== 1 && isSameElement(newJson[i], oldJson[index])) return false;
            if (growth !== -1 && isSameElement(newJson[i], newJson[index])) return false;
        }
    }

    for (const index of changed) {
        const elementPath = `${path}/${index}`;
        const removed = oldJson[index];
        const added = newJson[index];
        if (growth === -1) {
            patches.push({ op: "remove", path: elementPath });
        } else if (growth === 1) {
            patches.push({ op: "add", value: deepClone<Json>(added), path: elementPath });
        } else if (typeof removed === "object" && removed !== null && typeof added === "object" && added !== null) {
            const nested: PendingOp[] = [];
            generateDiff(removed, added, unchanged, nested, elementPath, hashCtx);
            for (const op of nested) patches.push(op);
        } else {
            patches.push({ op: "replace", value: deepClone<Json>(added), path: elementPath });
        }
    }

    unchanged.arrays.push({ path, values: newJson, changed: growth === -1 ? [] : changed });
    return true;
}

function isSameElement(a: MaybeReadonly<Json>, b: MaybeReadonly<Json>): boolean {
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
    for (const key in a) {
        const value = a[key as never] as Json;
        if (typeof value !== "object" && value !== b[key as never]) return false;
        break;
    }
    return deepEquals(a, b);
}

function transformArray(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    unchanged: Unchanged,
    path: string,
    hashCtx: HashContext,
): PendingOp[] {
    const oldSorted = sortedHashArray(oldJson, hashCtx);
    const newSorted = sortedHashArray(newJson, hashCtx);

    const sources = new Int32Array(newJson.length).fill(-1);
    const targets = new Int32Array(oldJson.length).fill(-1);
    const firstEqual = matchElements(oldSorted, newSorted, sources, targets);

    const patches: PendingOp[] = [];
    const diffElement = (from: MaybeReadonly<Json>, index: number): void => {
        const nested: PendingOp[] = [];
        generateDiff(from, newJson[index], unchanged, nested, `${path}/${index}`, hashCtx);
        for (const op of nested) patches.push(op);
    };

    const waiting = new WaitingElements(sources, targets);

    for (let index = 0, l = newJson.length; index < l; index++) {
        const source = sources[index];
        const value = newJson[index];
        const elementPath = `${path}/${index}`;

        if (source === -1) {
            const first = waiting.first();
            const copied = firstEqual[index];

            if (first !== -1 && targets[first] === -1) {
                const removed = oldJson[first];
                waiting.take(first);
                if (typeof removed === "object" && removed !== null && typeof value === "object" && value !== null) {
                    diffElement(removed, index);
                } else {
                    patches.push({ op: "replace", value: deepClone<Json>(value), path: elementPath });
                }
            } else if (copied < index && canCopy(newJson[copied], value, unchanged, hashCtx)) {
                patches.push({ op: "copy", from: `${path}/${copied}`, path: elementPath });
                if (!deepEqualsOnce(newJson[copied], value, hashCtx)) diffElement(newJson[copied], index);
            } else {
                patches.push({ op: "add", value: deepClone<Json>(value), path: elementPath });
            }
            continue;
        }

        let first = waiting.first();
        while (first !== source) {
            if (targets[first] === -1) {
                if (waiting.isMoving(source)) break;
                waiting.take(first);
                patches.push({ op: "remove", path: elementPath });
            } else {
                const offset = waiting.postpone(first);
                if (offset === -1) break;
                patches.push({ op: "move", from: elementPath, path: `${path}/${index + offset}` });
            }
            first = waiting.first();
        }

        const offset = waiting.take(source);
        if (offset > 0) patches.push({ op: "move", from: `${path}/${index + offset}`, path: elementPath });
        if (!deepEqualsOnce(oldJson[source], value, hashCtx)) diffElement(oldJson[source], index);
    }

    for (let first = waiting.first(); first !== -1; first = waiting.first()) {
        waiting.take(first);
        patches.push({ op: "remove", path: `${path}/${newJson.length}` });
    }

    recordUnchangedArrays(unchanged, hashCtx);
    for (const { hash: valueHash, index, value } of newSorted) {
        if (sources[index] !== -1) recordUnchanged(unchanged, valueHash, `${path}/${index}`, value as Json);
    }

    return patches;
}

function matchElements<T>(
    oldSorted: HashedValue<T>[],
    newSorted: HashedValue<T>[],
    sources: Int32Array,
    targets: Int32Array,
): Int32Array {
    const oldGroups = new Int32Array(targets.length).fill(-1);
    const firstEqual = new Int32Array(sources.length);
    const repeated: number[] = [];

    for (let i = 0, j = 0; j < newSorted.length;) {
        const wanted = newSorted[j].hash;
        const first = newSorted[j].index;
        const newStart = j;
        while (j < newSorted.length && newSorted[j].hash === wanted) firstEqual[newSorted[j++].index] = first;

        while (i < oldSorted.length && oldSorted[i].hash < wanted) i++;
        const oldStart = i;
        while (i < oldSorted.length && oldSorted[i].hash === wanted) oldGroups[oldSorted[i++].index] = first;

        if (i - oldStart === 1 && j - newStart === 1) {
            sources[first] = oldSorted[oldStart].index;
            targets[oldSorted[oldStart].index] = first;
        } else if (i > oldStart) {
            repeated.push(oldStart, i, newStart, j);
        }
    }
    if (repeated.length === 0) return firstEqual;

    matchNeighbours(oldGroups, firstEqual, sources, targets, 1);
    matchNeighbours(oldGroups, firstEqual, sources, targets, -1);

    for (let r = 0; r < repeated.length; r += 4) {
        let i = repeated[r];
        for (let j = repeated[r + 2]; j < repeated[r + 3]; j++) {
            const { index } = newSorted[j];
            if (sources[index] !== -1) continue;
            while (i < repeated[r + 1] && targets[oldSorted[i].index] !== -1) i++;
            if (i === repeated[r + 1]) break;
            sources[index] = oldSorted[i].index;
            targets[oldSorted[i].index] = index;
        }
    }
    return firstEqual;
}

function matchNeighbours(
    oldGroups: Int32Array,
    newGroups: Int32Array,
    sources: Int32Array,
    targets: Int32Array,
    step: 1 | -1,
): void {
    let neighbour = step === 1 ? 0 : targets.length - 1;
    for (let index = step === 1 ? 0 : sources.length - 1; index >= 0 && index < sources.length; index += step) {
        const isFree = sources[index] === -1 && targets[neighbour] === -1;
        if (isFree && oldGroups[neighbour] === newGroups[index]) {
            sources[index] = neighbour;
            targets[neighbour] = index;
        }
        neighbour = sources[index] === -1 ? -1 : sources[index] + step;
    }
}

class WaitingElements {
    declare private next: number;
    declare private readonly size: number;
    declare private readonly slots: Slots | undefined;

    constructor(sources: Int32Array, targets: Int32Array) {
        const moving = findMovingElements(sources, targets);
        this.next = 0;
        this.size = targets.length;
        this.slots = moving === undefined ? undefined : new Slots(sources, targets, moving);
    }

    first(): number {
        if (this.slots !== undefined) return this.slots.first();
        return this.next < this.size ? this.next : -1;
    }

    take(element: number): number {
        if (this.slots !== undefined) return this.slots.take(element);
        this.next++;
        return 0;
    }

    isMoving(element: number): boolean {
        return this.slots !== undefined && this.slots.moving[element] === 1;
    }

    postpone(element: number): number {
        return this.slots === undefined ? -1 : this.slots.postpone(element);
    }
}

class Slots {
    declare private next: number;
    declare private readonly size: number;
    declare private readonly elements: Int32Array;
    declare private readonly slotOf: Int32Array;
    declare private readonly laterSlotOf: Int32Array;
    declare private readonly isFilled: Uint8Array;
    declare private readonly filledCounts: Int32Array;
    declare readonly moving: Uint8Array;

    constructor(sources: Int32Array, targets: Int32Array, moving: Uint8Array) {
        const count = targets.length;
        const elements = new Int32Array(count * 2);
        const slotOf = new Int32Array(count);
        const laterSlotOf = new Int32Array(count).fill(-1);
        const isFilled = new Uint8Array(count * 2);
        const filledCounts = new Int32Array(count * 2 + 1);

        let size = 0;
        for (let element = 0; element < count; element++) {
            elements[size] = element;
            isFilled[size] = 1;
            slotOf[element] = size++;
            filledCounts[size] = 1;
            if (targets[element] === -1 || moving[element] === 1) continue;
            for (let index = targets[element] + 1; index < sources.length; index++) {
                const follower = sources[index];
                if (follower === -1) continue;
                if (moving[follower] === 0) break;
                elements[size] = follower;
                laterSlotOf[follower] = size++;
            }
        }
        for (let i = 1; i <= size; i++) {
            const parent = i + (i & -i);
            if (parent <= size) filledCounts[parent] += filledCounts[i];
        }

        this.next = 0;
        this.size = size;
        this.elements = elements;
        this.slotOf = slotOf;
        this.laterSlotOf = laterSlotOf;
        this.isFilled = isFilled;
        this.filledCounts = filledCounts;
        this.moving = moving;
    }

    first(): number {
        while (this.next < this.size && this.isFilled[this.next] === 0) this.next++;
        return this.next < this.size ? this.elements[this.next] : -1;
    }

    take(element: number): number {
        const slot = this.slotOf[element];
        this.setFilled(slot, 0);
        return this.countFilledBefore(slot);
    }

    postpone(element: number): number {
        const slot = this.laterSlotOf[element];
        if (slot <= this.slotOf[element]) return -1;
        this.setFilled(this.slotOf[element], 0);
        const offset = this.countFilledBefore(slot);
        this.slotOf[element] = slot;
        this.moving[element] = 0;
        this.setFilled(slot, 1);
        return offset;
    }

    private setFilled(slot: number, filled: 0 | 1): void {
        const { filledCounts, size } = this;
        const change = filled === 1 ? 1 : -1;
        this.isFilled[slot] = filled;
        for (let i = slot + 1; i <= size; i += i & -i) filledCounts[i] += change;
    }

    private countFilledBefore(slot: number): number {
        const { filledCounts } = this;
        let count = 0;
        for (let i = slot; i > 0; i &= i - 1) count += filledCounts[i];
        return count;
    }
}

function findMovingElements(sources: Int32Array, targets: Int32Array): Uint8Array | undefined {
    let isInOrder = true;
    let last = -1;
    for (const source of sources) {
        if (source === -1) continue;
        if (source < last) isInOrder = false;
        last = source;
    }
    if (isInOrder) return undefined;

    const ends: number[] = [];
    const previous = new Int32Array(targets.length);
    const moving = new Uint8Array(targets.length);
    for (const source of sources) {
        if (source === -1) continue;
        let low = 0;
        let high = ends.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (ends[middle] < source) low = middle + 1;
            else high = middle;
        }
        previous[source] = low === 0 ? -1 : ends[low - 1];
        ends[low] = source;
        moving[source] = 1;
    }
    for (let source = ends[ends.length - 1]; source !== -1; source = previous[source]) moving[source] = 0;
    return moving;
}

type PendingOp =
    Maxi.AddOp | (Maxi.RemoveOp & { value?: MaybeReadonly<Json> }) | Maxi.ReplaceOp | Maxi.MoveOp | Maxi.CopyOp;

type UnchangedList = { paths: string[]; hashes: number[]; values: MaybeReadonly<Json>[] };

type Unchanged = UnchangedList & {
    roots: [MaybeReadonly<Json | undefined>, MaybeReadonly<Json | undefined>] | undefined;
    arrays: { path: string; values: MaybeReadonly<JsonArray>; changed: number[] }[];
    lookups: number;
    firstByHash: Map<number, number> | undefined;
    indexed: number;
    removed: Set<unknown> | undefined;
    patchIndexes: Map<PendingOp[], PatchIndex> | undefined;
    editedCopies: Set<unknown> | undefined;
};

type PatchIndex = {
    indexed: number;
    byValue: Map<unknown, { positions: number[]; next: number }>;
    unaffected: Map<string, { start: number; end: number }>;
};

import { deepClone } from "./deepClone";
import { deepEquals, deepEqualsOnce } from "./deepEquals";
import type { HashContext, HashedValue, HashFn } from "./hash";
import { cachedHash, hash, sortedHashArray } from "./hash";
import { type Maxi, type Mini, minify } from "./patch";
import { encodeSegment } from "./pointer";
import type { Json, JsonArray, JsonObject, MaybeReadonly } from "./types";
import { hasOwn } from "./utils";
import { ValueMap } from "./valueMap";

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
    const hashFn = options?.hash ?? hash;
    const hashCtx: HashContext = {
        hash: hashFn,
        cache: new WeakMap(),
        differences: undefined,
        arrayDepth: hashFn === hash ? 0 : undefined,
    };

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
        editedCopies: undefined,
        patchIndex: undefined,
    };
    const pendingPatch: PendingOp[] = [];
    generateDiff(oldJson, newJson, unchanged, { ops: pendingPatch, start: 0 }, "", hashCtx);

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
        if (unchanged.firstByHash === undefined) unchanged.firstByHash = new ValueMap();
        const firstByHash = unchanged.firstByHash;
        for (; unchanged.indexed < hashes.length; unchanged.indexed++) {
            const h = hashes[unchanged.indexed] as number;
            if (firstByHash.get(h) === undefined) firstByHash.set(h, unchanged.indexed);
        }
        i = Number.isNaN(hashValue) ? undefined : firstByHash.get(hashValue);
    }

    if (i === undefined || i === -1) return undefined;
    return { path: unchanged.paths[i] as string, value: unchanged.values[i] as MaybeReadonly<Json> };
}

function recordUnchangedArrays(unchanged: Unchanged, hashCtx: HashContext): void {
    if (unchanged.arrays.length === 0) return;

    for (const { path, values, changed } of unchanged.arrays) {
        let next = 0;
        for (let i = 0, l = values.length; i < l; i++) {
            if (i === changed[next]) next++;
            else recordUnchanged(unchanged, cachedHash(values[i], hashCtx), `${path}/${i}`, values[i]);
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
    patches: PatchScope,
    path: string,
    hashCtx: HashContext,
): void {
    if (oldJson === newJson) return;

    const isOldArray = Array.isArray(oldJson);
    const isNewArray = Array.isArray(newJson);

    if (isOldArray && isNewArray) {
        const length = patches.ops.length;
        try {
            generateArrayDiff(oldJson, newJson, unchanged, patches, path, hashCtx);
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            patches.ops.fill(MOVED, length);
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
    patches: PatchScope,
    path: string,
): void {
    if (!deepEquals(oldJson, newJson)) patches.ops.push({ op: "replace", path, value: deepClone<Json>(newJson) });
}

function generateValueDiff(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    patches: PatchScope,
    path: string,
): void {
    if (newJson !== oldJson) patches.ops.push({ op: "replace", path, value: deepClone<Json>(newJson as Json) });
}

function generateObjectDiff(
    oldJson: MaybeReadonly<JsonObject>,
    newJson: MaybeReadonly<JsonObject>,
    unchanged: Unchanged,
    patches: PatchScope,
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
            if (unchanged.removed === undefined) unchanged.removed = new ValueMap();
            unchanged.removed.set(oldValue, true);
            patches.ops.push({ op: "remove", path: `${path}/${encodeSegment(oldKey)}`, value: oldValue });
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
                patches.ops.push({ op: "copy", path: newPath, from: match.path });
                if (!deepEqualsOnce(match.value, newVal, hashCtx)) {
                    generateDiff(match.value, newVal, unchanged, patches, newPath, hashCtx);
                }
                continue;
            }
        }

        const oldPath = unchanged.removed?.get(newVal) ? takeRemoved(newVal, unchanged, patches) : undefined;
        if (oldPath !== undefined) {
            patches.ops.push({ op: "move", from: oldPath, path: `${path}/${encodeSegment(newKey)}` });
        } else {
            patches.ops.push({ op: "add", path: `${path}/${encodeSegment(newKey)}`, value: deepClone<Json>(newVal) });
        }
    }
}

const MOVED: PendingOp = { op: "remove", path: "" };
const PATCH_SCAN_LENGTH = 32;

function takeRemoved(
    value: MaybeReadonly<Json | undefined>,
    unchanged: Unchanged,
    { ops, start }: PatchScope,
): string | undefined {
    const index = ops.length - start > PATCH_SCAN_LENGTH ? indexPatch(unchanged, ops) : undefined;
    const position =
        index === undefined ? findValueInPatch(value, ops, start) : findIndexedValue(value, ops, start, index);
    const op = ops[position];
    if (op?.op !== "remove") return undefined;
    if (index === undefined) {
        if (hasAffecting(op.path, ops, position + 1)) return undefined;
        ops.splice(position, 1);
    } else {
        if (hasIndexedAffecting(position, index)) return undefined;
        ops[position] = MOVED;
    }
    return op.path;
}

function indexPatch(unchanged: Unchanged, ops: PendingOp[]): PatchIndex {
    unchanged.patchIndex ??= { byValue: new ValueMap(), parents: [], path: "", node: createPathNode(0, undefined) };
    const index = unchanged.patchIndex;
    const { byValue, parents } = index;

    for (let position = parents.length; position < ops.length; position++) {
        const op = ops[position];
        parents.push(op === MOVED ? undefined : indexPath(op.path, position, op.op === "remove", index));
        if ("from" in op) indexPath(op.from, position, false, index);
        if (!("value" in op) || Number.isNaN(op.value)) continue;
        const same = byValue.get(op.value);
        if (same === undefined) byValue.set(op.value, { positions: [position], first: 0, next: undefined });
        else same.positions.push(position);
    }
    return index;
}

function findIndexedValue(
    value: MaybeReadonly<Json | undefined>,
    ops: PendingOp[],
    start: number,
    index: PatchIndex,
): number {
    const same = index.byValue.get(value);
    if (same === undefined) return -1;
    const { positions } = same;
    while (ops[positions[same.first]] === MOVED) same.first++;
    let i = same.first;
    if (i === positions.length) return -1;
    if (positions[i] >= start) return positions[i];
    for (let high = positions.length; i < high;) {
        const middle = (i + high) >> 1;
        if (positions[middle] < start) i = middle + 1;
        else high = middle;
    }
    while (ops[positions[i]] === MOVED) {
        same.next ??= positions.map((_, k) => k + 1);
        while (same.next.length < positions.length) same.next.push(same.next.length + 1);
        const following = same.next[i];
        if (ops[positions[following]] === MOVED) same.next[i] = same.next[following];
        i = following;
    }
    return positions[i] ?? -1;
}

function createPathNode(length: number, parent: PathNode | undefined): PathNode {
    return { length, parent, last: -1, lastIndexed: -1, children: undefined };
}

const SLASH = 47;

function indexPath(path: string, position: number, isRemove: boolean, index: PatchIndex): PathNode | undefined {
    const end = Math.max(path.lastIndexOf("/"), 0);
    let node = findNearestNode(path, end, index);
    while (node.length < end) {
        const to = path.indexOf("/", node.length + 1);
        const segment = path.slice(node.length, to);
        let child = node.children?.get(segment);
        if (child === undefined) {
            if (!isRemove) break;
            child = createPathNode(to, node);
            node.children ??= new Map();
            node.children.set(segment, child);
        }
        node = child;
    }
    index.path = path;
    index.node = node;
    if (node.length < end) return undefined;

    if (isDigit(path.charCodeAt(end + 1))) node.lastIndexed = position;
    const changed = node.children?.get(path.slice(end));
    if (changed !== undefined) changed.last = position;
    return node;
}

function findNearestNode(path: string, end: number, index: PatchIndex): PathNode {
    let node = index.node;
    let shared = 0;
    while (shared < end && path.charCodeAt(shared) === index.path.charCodeAt(shared)) shared++;
    if (node.length === end && shared === end) return node;
    while (node.parent !== undefined && (node.length > shared || path.charCodeAt(node.length) !== SLASH)) {
        node = node.parent;
    }
    return node;
}

function hasIndexedAffecting(position: number, { parents }: PatchIndex): boolean {
    const parent = parents[position];
    if (parent === undefined || parent.last > position) return true;
    for (let node = parent.parent; node !== undefined; node = node.parent) {
        if (node.last > position || node.lastIndexed > position) return true;
    }
    return false;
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

function findValueInPatch(newValue: MaybeReadonly<Json | undefined>, ops: PendingOp[], start: number): number {
    for (let i = start, l = ops.length; i < l; i++) {
        const p = ops[i];
        if ("value" in p && p.value === newValue) return i;
    }
    return -1;
}

function hasAffecting(path: string, ops: PendingOp[], start: number): boolean {
    for (let i = start, l = ops.length; i < l; i++) {
        if (affectsRemove(ops[i], path)) return true;
    }
    return false;
}

function affectsRemove(op: PendingOp, removedPath: string): boolean {
    return op !== MOVED && (affectsPath(op.path, removedPath) || ("from" in op && affectsPath(op.from, removedPath)));
}

const DIGIT_0 = 48;
const DIGIT_9 = 57;

function isDigit(charCode: number): boolean {
    return charCode >= DIGIT_0 && charCode <= DIGIT_9;
}

function affectsPath(path: string, removedPath: string): boolean {
    if (removedPath.startsWith(`${path}/`)) return true;

    const parentEnd = path.lastIndexOf("/") + 1;
    const first = path.charCodeAt(parentEnd);
    return (
        isDigit(first) && removedPath.startsWith(path.slice(0, parentEnd)) && removedPath.indexOf("/", parentEnd) !== -1
    );
}

function generateArrayDiff(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    unchanged: Unchanged,
    patches: PatchScope,
    path: string,
    hashCtx: HashContext,
): void {
    if (oldJson.length === 0 && newJson.length === 0) return;

    if (oldJson.length === 0) {
        patches.ops.push({ op: "replace", path, value: deepClone<Json>(newJson) });
        return;
    }

    const shorter = Math.min(oldJson.length, newJson.length);
    let start = 0;
    while (start < shorter && deepEqualsOnce(oldJson[start], newJson[start], hashCtx)) start++;
    if (start === oldJson.length && start === newJson.length) return;

    const canAlign = hashCtx.hash === hash;
    let oldEnd = oldJson.length;
    let newEnd = newJson.length;
    while (canAlign && Math.min(oldEnd, newEnd) > start && Math.max(oldEnd, newEnd) > start + 1) {
        if (!deepEqualsOnce(oldJson[oldEnd - 1], newJson[newEnd - 1], hashCtx)) break;
        oldEnd--;
        newEnd--;
    }

    if (canAlign && oldEnd === start + 1 && newEnd === start + 1) {
        diffElement(oldJson[start], newJson[start], unchanged, patches, `${path}/${start}`, hashCtx);
        unchanged.arrays.push({ path, values: newJson, changed: [start] });
        return;
    }

    const changes = canAlign ? findChanges(oldJson, newJson, start, oldEnd, newEnd, hashCtx) : undefined;
    if (changes === undefined || mayMoveOrCopy(oldJson, newJson, changes, hashCtx)) {
        transformArray(oldJson, newJson, changes, unchanged, patches, path, hashCtx);
        return;
    }

    const changed: number[] = [];
    for (const { op, source, index } of changes) {
        const elementPath = `${path}/${index}`;
        if (op !== "remove") changed.push(index);
        if (op === "remove") patches.ops.push({ op, path: elementPath });
        else if (op === "add") patches.ops.push({ op, value: deepClone<Json>(newJson[index]), path: elementPath });
        else diffElement(oldJson[source], newJson[index], unchanged, patches, elementPath, hashCtx);
    }
    unchanged.arrays.push({ path, values: newJson, changed });
}

function diffElement(
    from: MaybeReadonly<Json>,
    to: MaybeReadonly<Json>,
    unchanged: Unchanged,
    patches: PatchScope,
    path: string,
    hashCtx: HashContext,
): void {
    if (typeof from !== "object" || from === null || typeof to !== "object" || to === null) {
        patches.ops.push({ op: "replace", value: deepClone<Json>(to), path });
        return;
    }
    const { ops } = patches;
    generateDiff(from, to, unchanged, { ops, start: ops.length }, path, hashCtx);
}

type Change = { op: "add" | "remove" | "replace"; source: number; index: number };

const MAX_SHIFT = 4;
const MAX_PAIRWISE_CHANGES = 8;

function findChanges(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    start: number,
    oldEnd: number,
    newEnd: number,
    hashCtx: HashContext,
): Change[] {
    const changes: Change[] = [];
    let source = start;
    let index = start;
    let replaced = 0;
    while (source < oldEnd || index < newEnd) {
        const oldLeft = oldEnd - source;
        const newLeft = newEnd - index;
        let op: Change["op"] = oldLeft === 0 ? "add" : newLeft === 0 ? "remove" : "replace";
        if (op === "replace") {
            const canShift = replaced <= 2 + index / 4;
            if ((canShift || oldLeft === newLeft) && deepEqualsOnce(oldJson[source], newJson[index], hashCtx)) {
                source++;
                index++;
                continue;
            }
            if (canShift) op = findShift(oldJson, newJson, source, index, oldLeft, newLeft);
            if (op === "replace") replaced++;
        }
        changes.push({ op, source, index });
        if (op !== "add") source++;
        if (op !== "remove") index++;
    }
    return changes;
}

function findShift(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    source: number,
    index: number,
    oldLeft: number,
    newLeft: number,
): Change["op"] {
    if (oldLeft === newLeft && oldLeft <= MAX_SHIFT * 2) return "replace";
    for (let shift = 1; shift <= MAX_SHIFT; shift++) {
        const isAdded = shift < newLeft && isSameElement(oldJson[source], newJson[index + shift]);
        if (isAdded && newLeft >= oldLeft) return "add";
        if (shift < oldLeft && isSameElement(oldJson[source + shift], newJson[index])) return "remove";
        if (isAdded) return "add";
        if (oldLeft === newLeft && shift === 1 && startsEqual(oldJson[source], newJson[index])) return "replace";
        if (oldLeft === newLeft && isSameElement(oldJson[source + 1], newJson[index + 1])) return "replace";
    }
    return "replace";
}

function mayMoveOrCopy(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    changes: Change[],
    hashCtx: HashContext,
): boolean {
    const created = changes.filter(({ op }) => op !== "remove");
    if (created.length > MAX_PAIRWISE_CHANGES) {
        if (created.some(({ op }) => op === "add")) return true;
        const repeats = findRepeatByKey(oldJson, newJson, changes);
        if (repeats !== undefined) return repeats;
        const seen = new ValueMap<true>();
        const isRepeated = (value: MaybeReadonly<Json>): boolean => {
            const key = typeof value === "object" ? cachedHash(value, hashCtx) | 0 : value;
            if (seen.get(key)) return true;
            seen.set(key, true);
            return false;
        };
        return changes.some(
            ({ op, source, index }) => isRepeated(oldJson[source]) || (op === "replace" && isRepeated(newJson[index])),
        );
    }

    for (const change of created) {
        const value = newJson[change.index];
        for (const other of changes)
            if (other !== change && other.op !== "add" && isSameElement(value, oldJson[other.source])) return true;
        for (let i = 0, l = change.op === "add" ? newJson.length : 0; i < l; i++)
            if (i !== change.index && isSameElement(value, newJson[i])) return true;
    }
    return false;
}

const MAX_KEY_READS = 4;
const MAX_KEY_LENGTH = 64;

function findRepeatByKey(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    changes: Change[],
): boolean | undefined {
    const first = oldJson[changes[0].source];
    if (typeof first !== "object" || first === null || Array.isArray(first)) return undefined;

    let reads = changes.length * MAX_KEY_READS;
    for (const key in first) {
        const owners = new ValueMap<number>();
        let i = 0;
        for (; i < changes.length * 2 && reads > 0; i++) {
            const { op, source, index } = changes[i >> 1];
            if (i % 2 === 1 && op === "remove") continue;
            reads--;
            const element = i % 2 === 0 ? oldJson[source] : newJson[index];
            if (typeof element !== "object" || element === null) return undefined;
            const value: unknown = element[key as never];
            if (value === undefined || typeof value === "object") break;
            if (typeof value === "string" && value.length > MAX_KEY_LENGTH) break;
            const owner = owners.get(value);
            if (owner === undefined) {
                owners.set(value, i);
            } else if (owner >> 1 !== i >> 1) {
                const other = changes[owner >> 1];
                const isLate = i > changes.length / 4;
                if (isLate && isSameElement(owner % 2 === 0 ? oldJson[other.source] : newJson[other.index], element))
                    return true;
                break;
            }
        }
        if (i === changes.length * 2) return false;
    }
    return undefined;
}

function isSameElement(a: MaybeReadonly<Json>, b: MaybeReadonly<Json>): boolean {
    return startsEqual(a, b) !== false && deepEquals(a, b);
}

function startsEqual(a: MaybeReadonly<Json>, b: MaybeReadonly<Json>): boolean | undefined {
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
    for (const key in a) {
        const value = a[key as never] as Json;
        return typeof value === "object" ? undefined : value === b[key as never];
    }
    return undefined;
}

function transformArray(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    changes: Change[] | undefined,
    unchanged: Unchanged,
    patches: PatchScope,
    path: string,
    hashCtx: HashContext,
): void {
    if (hashCtx.arrayDepth !== undefined) hashCtx.arrayDepth++;
    const sources = new Int32Array(newJson.length).fill(-1);
    const targets = new Int32Array(oldJson.length).fill(-1);
    if (changes !== undefined) matchRuns(newJson, changes, sources, targets);
    const aligned = sources.slice();

    const oldSorted = sortedHashArray(oldJson, hashCtx, targets);
    const hasAdded = changes?.some(({ op }) => op === "add");
    const newSorted = sortedHashArray(newJson, hashCtx, hasAdded ? undefined : sources);
    let firstEqual = matchElements(oldSorted, newSorted, sources, targets);
    if (newSorted.length < newJson.length && sources.includes(-1))
        firstEqual = matchElements([], sortedHashArray(newJson, hashCtx), sources, targets);

    const changed: number[] = [];
    const waiting = new WaitingElements(sources, targets);

    for (let index = 0, l = newJson.length; index < l; index++) {
        const source = sources[index];
        const value = newJson[index];
        const elementPath = `${path}/${index}`;

        if (source === -1) {
            changed.push(index);
            const first = waiting.first();
            const copied = firstEqual[index];

            if (first !== -1 && targets[first] === -1) {
                waiting.take(first);
                diffElement(oldJson[first], value, unchanged, patches, elementPath, hashCtx);
            } else if (copied < index && canCopy(newJson[copied], value, unchanged, hashCtx)) {
                patches.ops.push({ op: "copy", from: `${path}/${copied}`, path: elementPath });
                if (!deepEqualsOnce(newJson[copied], value, hashCtx))
                    diffElement(newJson[copied], value, unchanged, patches, elementPath, hashCtx);
            } else {
                patches.ops.push({ op: "add", value: deepClone<Json>(value), path: elementPath });
            }
            continue;
        }

        let first = waiting.first();
        while (first !== source) {
            if (targets[first] === -1) {
                if (waiting.isMoving(source)) break;
                waiting.take(first);
                patches.ops.push({ op: "remove", path: elementPath });
            } else {
                const offset = waiting.postpone(first);
                if (offset === -1) break;
                patches.ops.push({ op: "move", from: elementPath, path: `${path}/${index + offset}` });
            }
            first = waiting.first();
        }

        const offset = waiting.take(source);
        if (offset > 0) patches.ops.push({ op: "move", from: `${path}/${index + offset}`, path: elementPath });
        if (aligned[index] === -1 && !deepEqualsOnce(oldJson[source], value, hashCtx))
            diffElement(oldJson[source], value, unchanged, patches, elementPath, hashCtx);
    }

    for (let first = waiting.first(); first !== -1; first = waiting.first()) {
        waiting.take(first);
        patches.ops.push({ op: "remove", path: `${path}/${newJson.length}` });
    }

    unchanged.arrays.push({ path, values: newJson, changed });
    if (hashCtx.arrayDepth !== undefined) hashCtx.arrayDepth--;
}

function matchRuns(
    newJson: MaybeReadonly<JsonArray>,
    changes: Change[],
    sources: Int32Array,
    targets: Int32Array,
): void {
    let source = 0;
    let index = 0;
    for (let i = 0; i <= changes.length; i++) {
        const change = changes[i];
        const end = change?.index ?? sources.length;
        for (; index > 0 && index < end && isSameElement(newJson[index - 1], newJson[index]); index++) source++;
        const isRun = index === 0 || end === sources.length || end - index > 1;
        for (; index < end; index++, source++) {
            if (!isRun) continue;
            sources[index] = source;
            targets[source] = index;
        }
        if (change?.op !== "add") source++;
        if (change?.op !== "remove") index++;
    }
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

        if (i - oldStart === 1 && j - newStart === 1 && sources[first] === -1) {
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
    firstByHash: ValueMap<number> | undefined;
    indexed: number;
    removed: ValueMap<true> | undefined;
    editedCopies: Set<unknown> | undefined;
    patchIndex: PatchIndex | undefined;
};

type PatchScope = { ops: PendingOp[]; start: number };

type PathNode = {
    length: number;
    parent: PathNode | undefined;
    last: number;
    lastIndexed: number;
    children: Map<string, PathNode> | undefined;
};

type PatchIndex = {
    byValue: ValueMap<{ positions: number[]; first: number; next: number[] | undefined }>;
    parents: (PathNode | undefined)[];
    path: string;
    node: PathNode;
};

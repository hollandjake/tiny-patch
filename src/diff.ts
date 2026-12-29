import { deepClone } from "./deepClone";
import { deepEquals, deepEqualsOnce } from "./deepEquals";
import type { HashContext, HashFn } from "./hash";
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
    };
    const pendingPatch: PendingOp[] = [];
    generateDiff(oldJson, newJson, unchanged, pendingPatch, "", hashCtx);

    for (let i = 0, l = pendingPatch.length; i < l; i++) {
        const patch = pendingPatch[i] as PendingOp;
        if (patch.op === "remove") pendingPatch[i] = { op: "remove", path: patch.path };
    }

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
            if (match !== undefined) {
                const newPath = `${path}/${encodeSegment(newKey)}`;
                patches.push({ op: "copy", path: newPath, from: match.path });
                if (!deepEqualsOnce(match.value, newVal, hashCtx)) {
                    generateDiff(match.value, newVal, unchanged, patches, newPath, hashCtx);
                }
                continue;
            }
        }

        const previousIndex = unchanged.removed?.has(newVal) ? findValueInPatch(newVal, patches) : -1;
        const previous = previousIndex !== -1 ? patches[previousIndex] : undefined;

        if (previous !== undefined && previous.op === "remove" && canDelayRemove(previousIndex, patches)) {
            const oldPath = previous.path;
            patches.splice(previousIndex, 1);
            patches.push({ op: "move", from: oldPath, path: `${path}/${encodeSegment(newKey)}` });
        } else {
            patches.push({ op: "add", path: `${path}/${encodeSegment(newKey)}`, value: deepClone<Json>(newVal) });
        }
    }
}

function findValueInPatch(newValue: MaybeReadonly<Json | undefined>, patches: PendingOp[]): number {
    for (let i = 0, l = patches.length; i < l; i++) {
        const p = patches[i];
        if ("value" in p && p.value === newValue) return i;
    }
    return -1;
}

function canDelayRemove(removeIndex: number, patches: PendingOp[]): boolean {
    const removedPath = (patches[removeIndex] as PendingOp).path;

    for (let i = removeIndex + 1, l = patches.length; i < l; i++) {
        const p = patches[i] as PendingOp;
        if (affectsPath(p.path, removedPath) || ("from" in p && affectsPath(p.from, removedPath))) return false;
    }
    return true;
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

type HashedChange = { value: MaybeReadonly<Json>; index: number; hash: number };

type PlannedOp =
    | ({ op: "add" } & HashedChange)
    | { op: "remove"; value: MaybeReadonly<Json>; index: number }
    | ({ op: "move"; from: number; valueOld: MaybeReadonly<Json> } & HashedChange);

type AppliedOp =
    | ({ op: "insert" | "replace" } & HashedChange)
    | { op: "remove"; value: MaybeReadonly<Json>; index: number; patchIndex: number }
    | ({ op: "move"; from: number; patchIndex: number } & HashedChange);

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
    const xSorted = sortedHashArray(oldJson, hashCtx);
    const ySorted = sortedHashArray(newJson, hashCtx);

    const planned: PlannedOp[] = [];
    const applied: AppliedOp[] = [];
    const arrUnchanged: HashedChange[] = [];
    const arrtmp: PendingOp[] = [];
    const matched: typeof ySorted = [];

    let i = 0;
    let j = 0;

    while (i < xSorted.length) {
        while (j < ySorted.length) {
            const x = xSorted[i];
            const y = ySorted[j];
            if (x !== undefined) {
                if (x.hash > y.hash) {
                    planned.push({ op: "add", value: y.value, index: y.index, hash: y.hash });
                    j++;
                } else if (x.hash === y.hash) {
                    matched.push(y);
                    planned.push({
                        op: "move",
                        value: y.value,
                        valueOld: x.value,
                        from: x.index,
                        index: y.index,
                        hash: y.hash,
                    });
                    i++;
                    j++;
                } else {
                    planned.push({ op: "remove", index: x.index, value: x.value });
                    i++;
                }
            } else {
                planned.push({ op: "add", value: y.value, index: y.index, hash: y.hash });
                j++;
            }
        }

        if (i < xSorted.length) {
            const x = xSorted[i];
            planned.push({ op: "remove", index: x.index, value: x.value });
            i++;
        }
    }

    if (planned.length <= PLANNED_OPS_INSERTION_SORT_THRESHOLD) {
        insertionSortPlannedOps(planned);
    } else {
        planned.sort(comparePlannedOps);
    }

    let positions: PositionTree | undefined;
    let copies: CopyIndex | undefined;
    let copyLookups = 0;

    for (let m = 0, l = planned.length; m < l; m++) {
        const current = planned[m];
        const prev = applied[applied.length - 1] as AppliedOp | undefined;

        switch (current.op) {
            case "add": {
                const { value, index, hash } = current;
                const newPath = `${path}/${index}`;

                if (prev?.op === "remove" && prev.index === index && prev.patchIndex === arrtmp.length - 1) {
                    applied.pop();
                    arrtmp.pop();
                    applied.push({ op: "replace", value, index, hash });
                    if (
                        typeof prev.value === "object" &&
                        prev.value !== null &&
                        typeof value === "object" &&
                        value !== null
                    ) {
                        const nested: PendingOp[] = [];
                        generateDiff(prev.value, value, unchanged, nested, newPath, hashCtx);
                        arrtmp.push(...nested);
                    } else {
                        arrtmp.push({ op: "replace", value: deepClone<Json>(value), path: newPath });
                    }
                    break;
                }

                const copyMatch =
                    copyLookups++ < COPY_SCAN_LIMIT
                        ? findCopyInArray(hash, applied, arrUnchanged)
                        : (copies ??= new CopyIndex(applied, arrUnchanged)).find(hash);
                if (copyMatch !== undefined) {
                    arrtmp.push({ op: "copy", from: `${path}/${copyMatch.index}`, path: newPath });
                    if (!deepEqualsOnce(copyMatch.value, value, hashCtx)) {
                        generateDiff(copyMatch.value, value, unchanged, arrtmp, newPath, hashCtx);
                    }
                } else {
                    arrtmp.push({ op: "add", value: deepClone<Json>(value), path: newPath });
                }
                applied.push({ op: "insert", value, index, hash });
                break;
            }
            case "remove": {
                let index =
                    applied.length <= REPLAY_LIMIT
                        ? currentIndex(current.index, applied)
                        : (positions ??= new PositionTree(oldJson.length, planned)).currentIndex(current.index, m);

                if (
                    prev?.op === "move" &&
                    prev.from === index &&
                    prev.from === prev.index + 1 &&
                    prev.patchIndex === arrtmp.length - 1
                ) {
                    index = prev.index;
                    applied.pop();
                    arrtmp.pop();
                }

                applied.push({ op: "remove", value: current.value, index, patchIndex: arrtmp.length });
                arrtmp.push({ op: "remove", path: `${path}/${index}` });
                break;
            }
            case "move": {
                const { value, valueOld, index, hash } = current;
                const from =
                    applied.length <= REPLAY_LIMIT
                        ? currentIndex(current.from, applied)
                        : (positions ??= new PositionTree(oldJson.length, planned)).currentIndex(current.from, m);
                const newPath = `${path}/${index}`;
                const isEqual = deepEqualsOnce(valueOld, value, hashCtx);

                if (index === from) {
                    if (isEqual) {
                        arrUnchanged.push(current);
                    } else {
                        const nested: PendingOp[] = [];
                        generateDiff(valueOld, value, unchanged, nested, newPath, hashCtx);
                        arrtmp.push(...nested);
                    }
                    break;
                }

                applied.push({ op: "move", value, index, hash, from, patchIndex: arrtmp.length });
                arrtmp.push({ op: "move", from: `${path}/${from}`, path: newPath });
                if (!isEqual) generateDiff(valueOld, value, unchanged, arrtmp, newPath, hashCtx);
                break;
            }
        }
    }

    recordUnchangedArrays(unchanged, hashCtx);
    for (const y of matched) recordUnchanged(unchanged, y.hash, `${path}/${y.index}`, y.value as Json);

    return arrtmp;
}

function currentIndex(oldIndex: number, applied: AppliedOp[]): number {
    let index = oldIndex;

    for (let i = 0, l = applied.length; i < l; i++) {
        const other = applied[i];
        switch (other.op) {
            case "insert":
                index++;
                break;
            case "remove":
                if (index > other.index) index--;
                break;
            case "move":
                if (index < other.from) index++;
                break;
        }
    }

    return index;
}

const REPLAY_LIMIT = 32;

class PositionTree {
    private seen = 0;
    private filled = 0;
    private readonly handled: Int32Array;
    private readonly planned: PlannedOp[];

    constructor(size: number, planned: PlannedOp[]) {
        this.handled = new Int32Array(size + 1);
        this.planned = planned;
    }

    currentIndex(oldIndex: number, plannedIndex: number): number {
        const { handled, planned } = this;
        for (; this.seen < plannedIndex; this.seen++) {
            const op = planned[this.seen];
            if (op.op !== "remove") this.filled++;
            if (op.op === "add") continue;
            const index = op.op === "move" ? op.from : op.index;
            for (let i = index + 1; i < handled.length; i += i & -i) handled[i]++;
        }

        let index = this.filled + oldIndex;
        for (let i = oldIndex; i > 0; i &= i - 1) index -= handled[i];
        return index;
    }
}

const PLANNED_OP_ORDER = { move: 0, remove: 1, add: 2 };

function comparePlannedOps(a: PlannedOp, b: PlannedOp): number {
    return a.index - b.index || PLANNED_OP_ORDER[a.op] - PLANNED_OP_ORDER[b.op];
}

const PLANNED_OPS_INSERTION_SORT_THRESHOLD = 128;

function insertionSortPlannedOps(ops: PlannedOp[]): void {
    for (let i = 1, l = ops.length; i < l; i++) {
        const cur = ops[i];
        let j = i - 1;
        while (j >= 0 && comparePlannedOps(ops[j], cur) > 0) {
            ops[j + 1] = ops[j];
            j--;
        }
        ops[j + 1] = cur;
    }
}

function findCopyInArray(hash: number, applied: AppliedOp[], arrUnchanged: HashedChange[]): HashedChange | undefined {
    for (let i = 0, l = applied.length; i < l; i++) {
        const other = applied[i];
        if (other.op !== "remove" && other.hash === hash) return other;
    }

    for (let i = 0, l = arrUnchanged.length; i < l; i++) {
        if (arrUnchanged[i].hash === hash) return arrUnchanged[i];
    }

    return undefined;
}

const COPY_SCAN_LIMIT = 32;

class FirstByHash {
    private indexed = 0;
    private readonly map = new Map<number, HashedChange>();
    private readonly ops: (HashedChange | AppliedOp)[];

    constructor(ops: (HashedChange | AppliedOp)[]) {
        this.ops = ops;
    }

    find(hash: number): HashedChange | undefined {
        for (; this.indexed < this.ops.length; this.indexed++) {
            const op = this.ops[this.indexed];
            if ("hash" in op && !this.map.has(op.hash)) this.map.set(op.hash, op);
        }
        return this.map.get(hash);
    }
}

class CopyIndex {
    private readonly applied: FirstByHash;
    private readonly unchanged: FirstByHash;

    constructor(applied: AppliedOp[], arrUnchanged: HashedChange[]) {
        this.applied = new FirstByHash(applied);
        this.unchanged = new FirstByHash(arrUnchanged);
    }

    find(hash: number): HashedChange | undefined {
        return this.applied.find(hash) ?? this.unchanged.find(hash);
    }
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
};

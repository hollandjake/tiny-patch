import { deepClone } from "./deepClone";
import { deepEquals, deepEqualsOnce } from "./deepEquals";
import type { HashContext, HashFn } from "./hash";
import { cachedHash, hash } from "./hash";
import { type Maxi, type Mini, minify } from "./patch";
import { encodeSegment } from "./pointer";
import type { Json, JsonArray, JsonObject, MaybeReadonly } from "./types";
import { hasInheritedKeys, hasOwn } from "./utils";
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
    if (oldJson === newJson) return [];

    const hashFn = options?.hash ?? hash;
    const hashCtx: HashContext = {
        hash: hashFn,
        cache: undefined,
        differences: undefined,
        arrayDepth: hashFn === hash && !hasInheritedKeys() ? 0 : undefined,
    };

    const unchanged: Unchanged = {
        gathered: undefined,
        oldRoot: oldJson,
        newRoot: newJson,
        arrays: undefined,
        lookups: 0,
        firstByHash: undefined,
        indexed: 0,
        removedCount: 0,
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

    return options?.transform === "minify" ? minify(patch) : patch;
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
    const { paths, hashes, values } = unchanged.gathered as UnchangedList;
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
    return { path: paths[i], value: values[i] };
}

function recordArray(unchanged: Unchanged, path: string, values: MaybeReadonly<JsonArray>, changed: number[]): void {
    const array = { path, values, changed };
    if (unchanged.arrays === undefined) unchanged.arrays = [array];
    else unchanged.arrays.push(array);
}

function recordUnchangedArrays(unchanged: Unchanged, gathered: UnchangedList, hashCtx: HashContext): void {
    if (unchanged.arrays === undefined) return;

    for (const { path, values, changed } of unchanged.arrays) {
        let next = 0;
        for (let i = 0, l = values.length; i < l; i++) {
            if (i === changed[next]) next++;
            else recordUnchanged(gathered, cachedHash(values[i], hashCtx), `${path}/${i}`, values[i]);
        }
    }
    unchanged.arrays = undefined;
}

function gatherUnchanged(unchanged: Unchanged, hashCtx: HashContext): UnchangedList {
    if (unchanged.gathered !== undefined) return unchanged.gathered;

    const gathered: UnchangedList = { paths: [], hashes: [], values: [] };
    const { oldRoot, newRoot } = unchanged;
    if (isObject(oldRoot) && isObject(newRoot)) generateUnchangedMembers(oldRoot, newRoot, gathered, "", hashCtx);

    unchanged.gathered = gathered;
    return gathered;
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
    } else if (isObject(oldJson) && isObject(newJson)) {
        hashCtx.differences ??= new Map();
        generateUnchangedMembers(oldJson, newJson, unchanged, path, hashCtx);
    }
}

function generateUnchangedMembers(
    oldJson: MaybeReadonly<JsonObject>,
    newJson: MaybeReadonly<JsonObject>,
    unchanged: UnchangedList,
    path: string,
    hashCtx: HashContext,
): void {
    try {
        for (const key of Object.keys(oldJson)) {
            if (!hasOwn(newJson, key)) continue;
            const oldValue = oldJson[key];
            const newValue = newJson[key];
            if (oldValue !== newValue && (typeof oldValue !== "object" || typeof newValue !== "object")) continue;
            generateUnchanged(oldValue, newValue, unchanged, `${path}/${encodeSegment(key)}`, hashCtx);
        }
    } catch (e) {
        if (!(e instanceof RangeError)) throw e;
    }
}

function isObject(value: MaybeReadonly<Json | undefined>): value is MaybeReadonly<JsonObject> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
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
        try {
            generateArrayDiff(oldJson, newJson, unchanged, patches, path, hashCtx);
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            generateDeepFallback(oldJson, newJson, patches, path);
        }
        return;
    }

    if (isObject(oldJson) && isObject(newJson)) {
        try {
            generateObjectDiff(oldJson, newJson, unchanged, patches, path, hashCtx);
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            generateDeepFallback(oldJson, newJson, patches, path);
        }
        return;
    }

    patches.ops.push({ op: "replace", path, value: deepClone<Json>(newJson as Json) });
}

function generateDeepFallback(
    oldJson: MaybeReadonly<Json>,
    newJson: MaybeReadonly<Json>,
    patches: PatchScope,
    path: string,
): void {
    if (!deepEquals(oldJson, newJson)) patches.ops.push({ op: "replace", path, value: deepClone<Json>(newJson) });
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
            unchanged.removedCount++;
            patches.ops.push({ op: "remove", path: `${path}/${encodeSegment(oldKey)}`, value: oldValue });
        }
    }

    if (!removed && newKeys.length === oldKeys.length) return;

    for (let i = 0, l = newKeys.length; i < l; i++) {
        const newKey = newKeys[i] as string;
        if (hasOwn(oldJson, newKey)) continue;

        const newVal = newJson[newKey];
        const newPath = `${path}/${encodeSegment(newKey)}`;
        let source = findSource(newVal, unchanged, patches, hashCtx, true);
        const isEdited = source === undefined && hashCtx.hash !== hash;
        if (isEdited) source = findSource(newVal, unchanged, patches, hashCtx, false);
        if (source === undefined) {
            patches.ops.push({ op: "add", path: newPath, value: deepClone<Json>(newVal) });
            continue;
        }
        patches.ops.push({ op: source.op, from: source.path, path: newPath });
        if (isEdited) generateDiff(source.value, newVal, unchanged, patches, newPath, hashCtx);
    }
}

type Source = { op: "move" | "copy"; path: string; value: MaybeReadonly<Json | undefined> };

function findSource(
    value: MaybeReadonly<Json>,
    unchanged: Unchanged,
    patches: PatchScope,
    hashCtx: HashContext,
    isExact: boolean,
): Source | undefined {
    const removed = unchanged.removedCount > 0 ? takeRemoved(value, unchanged, patches, hashCtx, isExact) : undefined;
    if (removed !== undefined) return { op: "move", path: removed.path, value: removed.value };

    const gathered = gatherUnchanged(unchanged, hashCtx);
    recordUnchangedArrays(unchanged, gathered, hashCtx);
    if (gathered.hashes.length === 0) return undefined;
    const match = findUnchanged(unchanged, cachedHash(value, hashCtx));
    if (match === undefined) return undefined;
    const canUse = isExact
        ? deepEqualsOnce(match.value, value, hashCtx)
        : canCopy(match.value, value, unchanged, hashCtx);
    return canUse ? { op: "copy", path: match.path, value: match.value } : undefined;
}

const MOVED: PendingOp = { op: "remove", path: "" };
const PATCH_SCAN_LENGTH = 8;

function takeRemoved(
    value: MaybeReadonly<Json | undefined>,
    unchanged: Unchanged,
    { ops, start }: PatchScope,
    hashCtx: HashContext,
    isExact: boolean,
): PendingRemoveOp | undefined {
    if (ops.length - start <= PATCH_SCAN_LENGTH) {
        const position = findValueInPatch(value, ops, start, hashCtx, isExact);
        const op = ops[position] as PendingRemoveOp | undefined;
        if (op === undefined || hasAffecting(op.path, ops, position + 1)) return undefined;
        ops.splice(position, 1);
        unchanged.removedCount--;
        return op;
    }

    unchanged.patchIndex ??= {
        values: createRemovedIndex([]),
        containers: undefined,
        parents: [],
        lastAffecting: -1,
        path: "",
        node: createPathNode(0, undefined),
    };
    const index = unchanged.patchIndex;
    const isValueContainer = isContainer(value);
    if (isValueContainer) index.containers ??= createRemovedIndex(hashCtx.hash === hash ? findMembers(value) : []);
    const removed = isValueContainer ? (index.containers as RemovedIndex) : index.values;
    if (removed.count < unchanged.removedCount)
        indexRemoves(ops, unchanged.removedCount, removed, isValueContainer, hashCtx);
    const key = isValueContainer ? containerKey(value, removed, hashCtx) : value;
    const same = removed.repeated?.get(key);
    const position = same === undefined ? removed.positions.get(key) : findRepeated(same, ops, start);
    if (position === undefined || position < start || ops[position] === MOVED) return undefined;
    const taken = ops[position] as PendingRemoveOp;
    if (isValueContainer && isExact && !deepEquals(taken.value, value)) return undefined;

    indexPaths(ops, index);
    if (hasIndexedAffecting(position, index)) return undefined;
    ops[position] = MOVED;
    return taken;
}

function isContainer(value: MaybeReadonly<Json | undefined>): value is MaybeReadonly<JsonObject | JsonArray> {
    return typeof value === "object" && value !== null;
}

function createRemovedIndex(members: string[][]): RemovedIndex {
    return { members, member: 0, positions: new ValueMap(), repeated: undefined, next: 0, count: 0 };
}

const MAX_MEMBERS = 4;
const MAX_MEMBER_DEPTH = 3;

function findMembers(
    value: MaybeReadonly<JsonObject | JsonArray>,
    path: string[] = [],
    members: string[][] = [],
): string[][] {
    for (const key in value) {
        if (members.length === MAX_MEMBERS) break;
        const member: MaybeReadonly<Json> = value[key as never];
        if (typeof member === "string" || typeof member === "number") members.push([...path, key]);
        else if (isContainer(member) && path.length + 1 < MAX_MEMBER_DEPTH)
            findMembers(member, [...path, key], members);
    }
    return members;
}

function containerKey(
    value: MaybeReadonly<JsonObject | JsonArray>,
    { members, member }: RemovedIndex,
    hashCtx: HashContext,
): unknown {
    if (member < members.length) {
        let found: MaybeReadonly<Json | undefined> = value;
        for (const key of members[member]) found = isContainer(found) ? found[key as never] : undefined;
        if (typeof found === "string" || typeof found === "number") return found;
    }
    return cachedHash(value, hashCtx);
}

function indexRemoves(
    ops: PendingOp[],
    count: number,
    removed: RemovedIndex,
    isForContainers: boolean,
    hashCtx: HashContext,
): void {
    for (; removed.count < count && removed.next < ops.length; removed.next++) {
        const op = ops[removed.next];
        if (op.op !== "remove" || !("value" in op)) continue;
        removed.count++;
        const { value } = op;
        if (isContainer(value) !== isForContainers) continue;
        const key = isContainer(value) ? containerKey(value, removed, hashCtx) : value;
        if (Number.isNaN(key)) continue;
        if (removed.repeated === undefined) {
            if (!removed.positions.set(key, removed.next)) continue;
            if (removed.member >= removed.members.length) removed.repeated = new ValueMap();
            else removed.member = removed.next > ops.length / 4 ? removed.members.length : removed.member + 1;
            removed.positions = new ValueMap();
            removed.next = -1;
            removed.count = 0;
            continue;
        }
        const same = removed.repeated.get(key);
        if (same === undefined) removed.repeated.set(key, { positions: [removed.next], first: 0, next: undefined });
        else same.positions.push(removed.next);
    }
}

function findRepeated(same: Positions, ops: PendingOp[], start: number): number | undefined {
    const { positions } = same;
    while (ops[positions[same.first]] === MOVED) same.first++;
    let i = same.first;
    if (positions[i] >= start) return positions[i];
    i = lowerBound(positions, start, i);
    while (ops[positions[i]] === MOVED) {
        same.next ??= positions.map((_, k) => k + 1);
        while (same.next.length < positions.length) same.next.push(same.next.length + 1);
        const following = same.next[i];
        if (ops[positions[following]] === MOVED) same.next[i] = same.next[following];
        i = following;
    }
    return positions[i];
}

function lowerBound(positions: number[], start: number, from: number): number {
    let low = from;
    for (let high = positions.length; low < high;) {
        const middle = (low + high) >> 1;
        if (positions[middle] < start) low = middle + 1;
        else high = middle;
    }
    return low;
}

function indexPaths(ops: PendingOp[], index: PatchIndex): void {
    const { parents } = index;
    for (let position = parents.length; position < ops.length; position++) {
        const op = ops[position];
        const isRemove = op.op === "remove";
        parents.push(op === MOVED ? undefined : indexPath(op.path, position, isRemove, index));
        if ("from" in op) indexPath(op.from, position, false, index);
    }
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

    const changed = node.children?.get(path.slice(end));
    if (changed !== undefined) changed.last = position;
    const isIndexed = isDigit(path.charCodeAt(end + 1));
    if (isIndexed) node.lastIndexed = position;
    if (isIndexed || changed !== undefined) index.lastAffecting = position;
    return node;
}

function findNearestNode(path: string, end: number, index: PatchIndex): PathNode {
    let node = index.node;
    const known = Math.min(node.length, end);
    let shared = path.slice(0, known) === index.path.slice(0, known) ? known : 0;
    while (shared < end && path.charCodeAt(shared) === index.path.charCodeAt(shared)) shared++;
    if (node.length === end && shared === end) return node;
    while (node.parent !== undefined && (node.length > shared || path.charCodeAt(node.length) !== SLASH)) {
        node = node.parent;
    }
    return node;
}

function hasIndexedAffecting(position: number, { parents, lastAffecting }: PatchIndex): boolean {
    const parent = parents[position];
    if (parent !== undefined && lastAffecting <= position) return false;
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

function findValueInPatch(
    newValue: MaybeReadonly<Json | undefined>,
    ops: PendingOp[],
    start: number,
    hashCtx: HashContext,
    isExact: boolean,
): number {
    const isNewContainer = isContainer(newValue);
    for (let i = start, l = ops.length; i < l; i++) {
        const p = ops[i];
        if (p.op !== "remove" || !("value" in p)) continue;
        if (p.value === newValue || (isNewContainer && isSameContainer(p.value, newValue, hashCtx, isExact))) return i;
    }
    return -1;
}

function isSameContainer(
    a: MaybeReadonly<Json | undefined>,
    b: MaybeReadonly<Json>,
    hashCtx: HashContext,
    isExact: boolean,
): boolean {
    if (!isContainer(a)) return false;
    return isExact ? isSameElement(a, b) : cachedHash(a, hashCtx) === cachedHash(b, hashCtx);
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
    if (oldJson.length === 0) {
        if (newJson.length === 0) return;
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
        recordArray(unchanged, path, newJson, [start]);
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
    recordArray(unchanged, path, newJson, changed);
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
            const isKnownDifferent = (source === start && index === start) || (oldLeft === 1 && newLeft === 1);
            if (
                !isKnownDifferent &&
                (canShift || oldLeft === newLeft) &&
                deepEqualsOnce(oldJson[source], newJson[index], hashCtx)
            ) {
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
    let created = 0;
    for (const { op } of changes) if (op !== "remove") created++;
    if (created === 0) return false;
    if (created > MAX_PAIRWISE_CHANGES) {
        if (changes.some(({ op }) => op === "add")) return true;
        const repeats = findRepeatByKey(oldJson, newJson, changes);
        if (repeats !== undefined) return repeats;
        const seen = new ValueMap<true>();
        const isRepeated = (value: MaybeReadonly<Json>): boolean =>
            seen.set(typeof value === "object" ? cachedHash(value, hashCtx) : value, true);
        return changes.some(
            ({ op, source, index }) => isRepeated(oldJson[source]) || (op === "replace" && isRepeated(newJson[index])),
        );
    }

    for (const change of changes) {
        if (change.op === "remove") continue;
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

    const skipMatched = sources.some((source) => source !== -1) && !changes?.some(({ op }) => op === "add");
    let firstEqual = matchElements(oldJson, newJson, hashCtx, sources, targets, skipMatched);
    if (skipMatched && sources.includes(-1)) firstEqual = matchElements([], newJson, hashCtx, sources, targets, false);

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

    recordArray(unchanged, path, newJson, changed);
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

function matchElements(
    oldJson: MaybeReadonly<JsonArray>,
    newJson: MaybeReadonly<JsonArray>,
    hashCtx: HashContext,
    sources: Int32Array,
    targets: Int32Array,
    skipMatched: boolean,
): Int32Array {
    const firstByHash = new ValueMap<number>();
    const firstEqual = new Int32Array(newJson.length);
    const counts = new Int32Array(newJson.length);
    for (let index = 0; index < newJson.length; index++) {
        if (skipMatched && sources[index] !== -1) continue;
        const hash = cachedHash(newJson[index], hashCtx);
        const first = firstByHash.get(hash) ?? index;
        if (first === index) firstByHash.set(hash, index);
        firstEqual[index] = first;
        counts[first]++;
    }

    const oldGroups = new Int32Array(oldJson.length).fill(-1);
    const nextInGroup = new Int32Array(oldJson.length);
    const firstInGroup = new Int32Array(newJson.length).fill(-1);
    for (let index = oldJson.length - 1; index >= 0; index--) {
        if (targets[index] !== -1) continue;
        const group = firstByHash.get(cachedHash(oldJson[index], hashCtx));
        if (group === undefined) continue;
        oldGroups[index] = group;
        nextInGroup[index] = firstInGroup[group];
        firstInGroup[group] = index;
    }

    for (let index = 0; index < newJson.length; index++) {
        const only = firstInGroup[index];
        if (only === -1 || counts[index] > 1 || nextInGroup[only] !== -1 || sources[index] !== -1) continue;
        sources[index] = only;
        targets[only] = index;
    }
    matchNeighbours(oldGroups, firstEqual, sources, targets, 1);
    matchNeighbours(oldGroups, firstEqual, sources, targets, -1);

    for (let index = 0; index < newJson.length; index++) {
        if (sources[index] !== -1) continue;
        const group = firstEqual[index];
        let source = firstInGroup[group];
        while (source !== -1 && targets[source] !== -1) source = nextInGroup[source];
        firstInGroup[group] = source;
        if (source === -1) continue;
        sources[index] = source;
        targets[source] = index;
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
    declare private readonly moving: Uint8Array | undefined;
    declare private next: number;
    declare private size: number;
    declare private readonly elements: Int32Array;
    declare private readonly slotOf: Int32Array;
    declare private readonly laterSlotOf: Int32Array;
    declare private readonly filledCounts: Int32Array;

    constructor(sources: Int32Array, targets: Int32Array) {
        const count = targets.length;
        const moving = findMovingElements(sources, targets);
        this.moving = moving;
        this.next = 0;
        this.size = count;
        if (moving === undefined) return;

        const elements = new Int32Array(count * 2);
        const slotOf = new Int32Array(count);
        const laterSlotOf = new Int32Array(count).fill(-1);
        const filledCounts = new Int32Array(count * 2 + 1);

        let size = 0;
        for (let element = 0; element < count; element++) {
            elements[size] = element;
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

        this.size = size;
        this.elements = elements;
        this.slotOf = slotOf;
        this.laterSlotOf = laterSlotOf;
        this.filledCounts = filledCounts;
    }

    first(): number {
        const { size, elements, slotOf } = this;
        if (this.moving === undefined) return this.next < size ? this.next : -1;
        while (this.next < size && slotOf[elements[this.next]] !== this.next) this.next++;
        return this.next < size ? elements[this.next] : -1;
    }

    take(element: number): number {
        if (this.moving === undefined) {
            this.next++;
            return 0;
        }
        const slot = this.slotOf[element];
        this.slotOf[element] = -1;
        this.count(slot, -1);
        return this.countBefore(slot);
    }

    isMoving(element: number): boolean {
        return this.moving !== undefined && this.moving[element] === 1;
    }

    postpone(element: number): number {
        const slot = this.laterSlotOf[element];
        if (slot <= this.slotOf[element]) return -1;
        this.take(element);
        const offset = this.countBefore(slot);
        this.slotOf[element] = slot;
        (this.moving as Uint8Array)[element] = 0;
        this.count(slot, 1);
        return offset;
    }

    private count(slot: number, change: 1 | -1): void {
        const { filledCounts, size } = this;
        for (let i = slot + 1; i <= size; i += i & -i) filledCounts[i] += change;
    }

    private countBefore(slot: number): number {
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

type PendingRemoveOp = Maxi.RemoveOp & { value?: MaybeReadonly<Json> };

type PendingOp = Maxi.AddOp | PendingRemoveOp | Maxi.ReplaceOp | Maxi.MoveOp | Maxi.CopyOp;

type UnchangedList = { paths: string[]; hashes: number[]; values: MaybeReadonly<Json>[] };

type Unchanged = {
    gathered: UnchangedList | undefined;
    oldRoot: MaybeReadonly<Json | undefined>;
    newRoot: MaybeReadonly<Json | undefined>;
    arrays: { path: string; values: MaybeReadonly<JsonArray>; changed: number[] }[] | undefined;
    lookups: number;
    firstByHash: ValueMap<number> | undefined;
    indexed: number;
    removedCount: number;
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

type Positions = { positions: number[]; first: number; next: number[] | undefined };

type RemovedIndex = {
    members: string[][];
    member: number;
    positions: ValueMap<number>;
    repeated: ValueMap<Positions> | undefined;
    next: number;
    count: number;
};

type PatchIndex = {
    values: RemovedIndex;
    containers: RemovedIndex | undefined;
    parents: (PathNode | undefined)[];
    lastAffecting: number;
    path: string;
    node: PathNode;
};

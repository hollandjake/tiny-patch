import { deepClone } from "./deepClone";
import { deepEquals } from "./deepEquals";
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
    const hashCtx: HashContext = { hash: options?.hash ?? hash, cache: new WeakMap() };

    const unchanged: Unchanged = { paths: [], hashes: [], values: [] };
    generateUnchanged(oldJson, newJson, unchanged, "", hashCtx);

    const pendingPatch: PendingOp[] = [];
    generateDiff(oldJson, newJson, unchanged, pendingPatch, "", hashCtx);

    for (let i = 0, l = pendingPatch.length; i < l; i++) {
        const patch = pendingPatch[i] as PendingOp;
        if (patch.op === "remove") delete patch.value;
    }

    const patch = pendingPatch as Maxi.Patch;

    switch (options?.transform) {
        case "minify":
            return minify(patch);
        default:
            return patch;
    }
}

function recordUnchanged(unchanged: Unchanged, hashValue: number, path: string, jsonValue: MaybeReadonly<Json>): void {
    unchanged.paths.push(path);
    unchanged.hashes.push(hashValue);
    unchanged.values.push(jsonValue);
}

type UnchangedMatch = { path: string; value: MaybeReadonly<Json> };

function findUnchanged(unchanged: Unchanged, hashValue: number): UnchangedMatch | undefined {
    const hashes = unchanged.hashes;
    for (let i = 0, l = hashes.length; i < l; i++) {
        if (hashes[i] === hashValue) {
            return { path: unchanged.paths[i] as string, value: unchanged.values[i] as MaybeReadonly<Json> };
        }
    }
    return undefined;
}

function generateUnchanged(
    oldJson: MaybeReadonly<Json | undefined>,
    newJson: MaybeReadonly<Json | undefined>,
    unchanged: Unchanged,
    path: string,
    hashCtx: HashContext,
): void {
    if (deepEquals(oldJson, newJson)) {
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
    unchanged: Unchanged,
    path: string,
    hashCtx: HashContext,
): void {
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
            generateDiff(oldValue, newJson[oldKey], unchanged, patches, `${path}/${encodeSegment(oldKey)}`, hashCtx);
        } else {
            removed = true;
            patches.push({ op: "remove", path: `${path}/${encodeSegment(oldKey)}`, value: oldValue });
        }
    }

    if (!removed && newKeys.length === oldKeys.length) return;

    for (let i = 0, l = newKeys.length; i < l; i++) {
        const newKey = newKeys[i] as string;
        if (hasOwn(oldJson, newKey)) continue;

        const newVal = newJson[newKey];

        if (unchanged.hashes.length > 0) {
            const match = findUnchanged(unchanged, cachedHash(newVal, hashCtx));
            if (match !== undefined) {
                const newPath = `${path}/${encodeSegment(newKey)}`;
                patches.push({ op: "copy", path: newPath, from: match.path });
                if (!deepEquals(match.value, newVal)) {
                    generateDiff(match.value, newVal, unchanged, patches, newPath, hashCtx);
                }
                continue;
            }
        }

        const previousIndex = findValueInPatch(newVal, patches);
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

type ArrOp = "add" | "remove" | "move" | "replace" | "copy";

interface ArrPatch {
    op: ArrOp;
    value?: MaybeReadonly<Json>;
    valueOld?: MaybeReadonly<Json>;
    from?: number;
    index: number;
    hash?: number;
    patchIndex?: number;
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

    if (deepEquals(oldJson, newJson)) return;

    const arrayPatches = transformArray(oldJson, newJson, unchanged, path, hashCtx);
    for (let i = 0, l = arrayPatches.length; i < l; i++) {
        patches.push(arrayPatches[i] as PendingOp);
    }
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

    const arrPatch: ArrPatch[] = [];
    const arrUnchanged: ArrPatch[] = [];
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
                    arrPatch.push({ op: "add", value: y.value, index: y.index, hash: y.hash });
                    j++;
                } else if (x.hash === y.hash) {
                    matched.push(y);
                    arrPatch.push({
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
                    arrPatch.push({ op: "remove", index: x.index, value: x.value });
                    i++;
                }
            } else {
                arrPatch.push({ op: "add", value: y.value, index: y.index, hash: y.hash });
                j++;
            }
        }

        if (i < xSorted.length) {
            const x = xSorted[i];
            arrPatch.push({ op: "remove", index: x.index, value: x.value });
            i++;
        }
    }

    if (arrPatch.length <= ARR_PATCH_INSERTION_SORT_THRESHOLD) {
        insertionSortArrPatch(arrPatch);
    } else {
        arrPatch.sort(compareArrPatch);
    }

    let m = 0;
    while (arrPatch[m] !== undefined) {
        const current = arrPatch[m] as ArrPatch;

        switch (current.op) {
            case "add": {
                current.index = transformIndex(current, m, arrPatch);

                const prev = arrPatch[m - 1];
                if (
                    prev !== undefined &&
                    prev.op === "remove" &&
                    prev.index === current.index &&
                    prev.patchIndex === arrtmp.length - 1
                ) {
                    if (
                        typeof prev.value === "object" &&
                        prev.value !== null &&
                        typeof current.value === "object" &&
                        current.value !== null
                    ) {
                        const tmPatch: PendingOp[] = [];
                        generateDiff(prev.value, current.value, unchanged, tmPatch, `${path}/${prev.index}`, hashCtx);
                        current.op = "replace";
                        arrPatch.splice(m - 1, 1);
                        arrtmp.pop();
                        arrtmp.push(...tmPatch);
                        continue;
                    }

                    current.op = "replace";
                    arrPatch.splice(m - 1, 1);
                    arrtmp.pop();
                    arrtmp.push({
                        op: "replace",
                        value: deepClone<Json>(current.value as Json),
                        path: `${path}/${current.index}`,
                    });
                    continue;
                }

                const copyMatch = findCopyInArray(current, m, arrPatch, arrUnchanged);
                if (copyMatch !== undefined) {
                    current.op = "copy";
                    current.from = copyMatch.index;
                    const newPath = `${path}/${current.index}`;
                    arrtmp.push({ op: "copy", from: `${path}/${current.from}`, path: newPath });
                    if (!deepEquals(copyMatch.value, current.value as Json)) {
                        generateDiff(copyMatch.value, current.value as Json, unchanged, arrtmp, newPath, hashCtx);
                    }
                } else {
                    arrtmp.push({
                        op: "add",
                        value: deepClone<Json>(current.value as Json),
                        path: `${path}/${current.index}`,
                    });
                }
                break;
            }
            case "remove": {
                current.index = transformIndex(current, m, arrPatch);

                const prev = arrPatch[m - 1];
                if (
                    prev !== undefined &&
                    prev.op === "move" &&
                    prev.from === current.index &&
                    prev.from === prev.index + 1 &&
                    prev.patchIndex === arrtmp.length - 1
                ) {
                    current.index = prev.index;
                    arrPatch.splice(m - 1, 1);
                    arrtmp.pop();
                    current.patchIndex = arrtmp.length;
                    arrtmp.push({ op: "remove", path: `${path}/${prev.index}` });
                    continue;
                }

                current.patchIndex = arrtmp.length;
                arrtmp.push({ op: "remove", path: `${path}/${current.index}` });
                break;
            }
            case "move": {
                current.from = transformIndex(current, m, arrPatch);

                if (current.index === current.from) {
                    if (deepEquals(current.valueOld as Json, current.value as Json)) {
                        arrUnchanged.push(current);
                        arrPatch.splice(m, 1);
                        continue;
                    }

                    const tmMove: PendingOp[] = [];
                    generateDiff(
                        current.valueOld,
                        current.value,
                        unchanged,
                        tmMove,
                        `${path}/${current.index}`,
                        hashCtx,
                    );
                    arrPatch.splice(m, 1);
                    arrtmp.push(...tmMove);
                    continue;
                }

                const newPath = `${path}/${current.index}`;
                current.patchIndex = arrtmp.length;
                arrtmp.push({ op: "move", from: `${path}/${current.from}`, path: newPath });
                if (!deepEquals(current.valueOld as Json, current.value as Json)) {
                    generateDiff(current.valueOld, current.value, unchanged, arrtmp, newPath, hashCtx);
                }
                break;
            }
        }

        m++;
    }

    for (const y of matched) recordUnchanged(unchanged, y.hash, `${path}/${y.index}`, y.value as Json);

    return arrtmp;
}

function transformIndex(element: ArrPatch, m: number, array: ArrPatch[]): number {
    let finalIndex: number;

    switch (element.op as "add" | "remove" | "move") {
        case "add":
            return element.index;
        case "remove":
            finalIndex = element.index;
            break;
        case "move":
            finalIndex = element.from as number;
            break;
    }

    for (let i = 0; i < m; i++) {
        const other = array[i];
        switch (other.op) {
            case "remove":
                if (finalIndex > other.index) finalIndex--;
                break;
            case "add":
            case "copy":
                finalIndex++;
                break;
            case "replace":
                break;
            case "move": {
                const from = other.from as number;
                const min = Math.min(from, other.index);
                const max = Math.max(from, other.index);
                if (finalIndex >= min && finalIndex <= max) {
                    finalIndex++;
                }
                break;
            }
        }
    }

    return finalIndex;
}

type SortableArrOp = "add" | "remove" | "move";

function operationValue(op: SortableArrOp): number {
    switch (op) {
        case "move":
            return 0;
        case "remove":
            return 1;
        case "add":
            return 2;
    }
}

function compareArrPatch(a: ArrPatch, b: ArrPatch): number {
    if (a.index === b.index) {
        return operationValue(a.op as SortableArrOp) > operationValue(b.op as SortableArrOp) ? 1 : -1;
    }
    return a.index - b.index;
}

const ARR_PATCH_INSERTION_SORT_THRESHOLD = 128;

function insertionSortArrPatch(arr: ArrPatch[]): void {
    for (let i = 1, l = arr.length; i < l; i++) {
        const cur = arr[i] as ArrPatch;
        let j = i - 1;
        while (j >= 0 && compareArrPatch(arr[j] as ArrPatch, cur) > 0) {
            arr[j + 1] = arr[j] as ArrPatch;
            j--;
        }
        arr[j + 1] = cur;
    }
}

type ArrCopyMatch = { index: number; value: MaybeReadonly<Json> };

function findCopyInArray(
    element: ArrPatch,
    m: number,
    array: ArrPatch[],
    arrUnchanged: ArrPatch[],
): ArrCopyMatch | undefined {
    for (let i = 0; i < m; i++) {
        const other = array[i] as ArrPatch;
        if (element.hash === other.hash) return { index: other.index, value: other.value as MaybeReadonly<Json> };
    }

    for (let i = 0, l = arrUnchanged.length; i < l; i++) {
        const u = arrUnchanged[i] as ArrPatch;
        if (element.hash === u.hash) return { index: u.index, value: u.value as MaybeReadonly<Json> };
    }

    return undefined;
}

type PendingOp =
    Maxi.AddOp | (Maxi.RemoveOp & { value?: MaybeReadonly<Json> }) | Maxi.ReplaceOp | Maxi.MoveOp | Maxi.CopyOp;

type Unchanged = { paths: string[]; hashes: number[]; values: MaybeReadonly<Json>[] };

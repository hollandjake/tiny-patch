import { BlockList } from "./blockList";
import { deepClone } from "./deepClone";
import { deepEquals } from "./deepEquals";
import { InvalidOperationError, MissingError, TestError } from "./error";
import { type Maxi, maximize, type Patch } from "./patch";
import { decodePointer, decodeSegment, evaluatePointer, type OpenLists } from "./pointer";
import type { Json, JsonArray, JsonObject, MaybeReadonly } from "./types";
import { hasOwn, setOwn } from "./utils";

export interface ApplyOptions {
    /**
     * When a "move" op renames a key within the same parent object, preserve the key's original
     * position instead of moving it to the end (the plain remove+add behavior). Disabled by
     * default since it costs an extra rebuild of the parent object.
     */
    preserveKeyOrder?: boolean;
}

interface Run {
    renames: Map<string, string> | undefined;
    keys: string[];
    values: Json[];
    last: number;
    keysCopied: number;
    rebuilds: Map<JsonObject, number>;
    positions: Map<JsonObject, KeyPositions>;
    shifted: Map<JsonArray, number>;
    lists: OpenLists;
}

interface KeyPositions {
    byKey: Map<string, number>;
    first: number;
    last: number;
}

const UNORDERED_RUN_MIN_PATCH = 32;

export function apply(target: MaybeReadonly<Json | undefined>, patch: Patch, options?: ApplyOptions): Json | undefined {
    const maxiPatch = maximize(patch);
    const numPatches = maxiPatch.length;

    const preserveKeyOrder = options?.preserveKeyOrder ?? false;
    const run: Run | undefined =
        numPatches > (preserveKeyOrder ? 1 : UNORDERED_RUN_MIN_PATCH)
            ? {
                  renames: preserveKeyOrder ? new Map() : undefined,
                  keys: [],
                  values: [],
                  last: 0,
                  keysCopied: 0,
                  rebuilds: new Map(),
                  positions: new Map(),
                  shifted: new Map(),
                  lists: new Map(),
              }
            : undefined;

    let result = target as Json | undefined;
    let i = 0;

    for (; i < numPatches; i++) {
        const op = maxiPatch[i];
        if (op.op !== "test") break;
        test(result, op.path, op.value);
    }

    const next = maxiPatch[i];
    if (next?.op !== "replace" || next.path !== "") result = deepClone(result);

    for (; i < numPatches; i++) {
        const op = maxiPatch[i];
        switch (op.op) {
            case "add":
                result = add(result, op.path, op.value, run, maxiPatch, i);
                if (run !== undefined && run.last > i) i = run.last;
                break;
            case "remove":
                result = remove(result, op.path, run, maxiPatch, i);
                if (run !== undefined && run.last > i) i = run.last;
                break;
            case "replace":
                result = replace(result, op.path, op.value, run);
                break;
            case "move":
                result = move(result, op.from, op.path, preserveKeyOrder, run, maxiPatch, i);
                if (run !== undefined && run.last > i) i = run.last;
                break;
            case "copy":
                result = copy(result, op.from, op.path, run);
                break;
            case "test":
                result = test(result, op.path, op.value, run);
                break;
            default:
                throw new InvalidOperationError(op);
        }
    }

    if (run !== undefined) {
        for (const array of run.lists.keys()) closeList(array, run);
        for (const object of run.positions.keys()) sortKeys(object, run);
    }
    return result;
}

function add(
    target: Json | undefined,
    path: string,
    value: Json,
    run?: Run,
    patch: Maxi.Patch = [],
    index = 0,
): Json | undefined {
    const tokens = decodePointer(path);
    const [parent, key] = evaluatePointer(tokens, target, false, run?.lists);
    if (key === undefined) return deepClone(value);

    if (run === undefined || !applyArrayRun(run, parent, path, patch, index)) {
        addAt(tokens, parent, key, deepClone(value), run);
    }
    return target;
}

function addAt(tokens: string[], parent: JsonObject | JsonArray, key: string, value: Json, run: Run | undefined): void {
    if (Array.isArray(parent)) {
        const index = Number(key);
        const list = openList(parent, index, run);
        if (index > (list ?? parent).length) throw new MissingError(tokens);
        if (list === undefined) parent.splice(index, 0, value);
        else list.insert(index, value);
    } else {
        parent[key] = value;
        const positions = run?.positions.get(parent);
        if (positions !== undefined && !positions.byKey.has(key)) positions.byKey.set(key, ++positions.last);
    }
}

function remove(
    target: Json | undefined,
    path: string,
    run: Run | undefined,
    patch: Maxi.Patch,
    index: number,
): Json | undefined {
    const tokens = decodePointer(path);

    if (tokens.length === 0) return undefined;

    const [parent, key] = evaluatePointer(tokens, target, true, run?.lists);
    if (key === undefined) return undefined;

    if (run === undefined || !applyArrayRun(run, parent, path, patch, index)) removeAt(parent, key, run);
    return target;
}

const ARRAY_RUN_MIN_LENGTH = 4096;
const ARRAY_RUN_MIN_OPS = 16;

function applyArrayRun(
    run: Run,
    parent: JsonObject | JsonArray,
    path: string,
    patch: Maxi.Patch,
    start: number,
): boolean {
    if (!Array.isArray(parent) || parent.length < ARRAY_RUN_MIN_LENGTH) return false;

    const prefix = path.slice(0, path.lastIndexOf("/") + 1);
    let end = 0;
    for (let i = start; i < start + ARRAY_RUN_MIN_OPS; i++) {
        const position = runPosition(patch[i], prefix, end);
        if (position === -1) return false;
        end = patch[i].op === "add" ? position + 1 : position;
    }

    const first = runPosition(patch[start], prefix, 0);
    if (openList(parent, first, run, SHIFTS_PER_PASS) !== undefined) return false;
    const tail: Json[] = [];
    let read = first;
    end = first;
    for (let i = start; i < patch.length; i++) {
        const op = patch[i];
        const position = runPosition(op, prefix, end);
        const source = read + position - end;
        if (position === -1 || source > parent.length || (op.op === "remove" && parent[source] === undefined)) break;

        while (read < source) tail.push(parent[read++]);
        if (op.op === "add") tail.push(deepClone(op.value));
        else read++;
        end = first + tail.length;
        run.last = i;
    }
    if (run.last <= start) return false;

    while (read < parent.length) tail.push(parent[read++]);
    for (let i = 0, l = tail.length; i < l; i++) parent[first + i] = tail[i];
    parent.length = first + tail.length;
    return true;
}

function runPosition(op: Maxi.Op | undefined, prefix: string, end: number): number {
    if (op === undefined || (op.op !== "add" && op.op !== "remove")) return -1;
    const key = siblingKey(op.path, prefix);
    const position = Number(key);
    return String(position) === key && Number.isInteger(position) && position >= end ? position : -1;
}

function removeAt(parent: JsonObject | JsonArray, key: string, run: Run | undefined): void {
    if (Array.isArray(parent)) {
        const index = Number(key);
        const list = openList(parent, index, run);
        if (list === undefined) parent.splice(index, 1);
        else list.remove(index);
    } else {
        delete parent[key];
        run?.positions.get(parent)?.byKey.delete(key);
    }
}

const LIST_MIN_LENGTH = 4096;
const LIST_MIN_SHIFTS = 32;
const SHIFTS_PER_PASS = 8;

function openList(array: JsonArray, index: number, run: Run | undefined, shifts = 1): BlockList | undefined {
    if (run === undefined) return undefined;
    let list = run.lists.get(array);
    if (list !== undefined || array.length < LIST_MIN_LENGTH) return list;

    const shifted = (run.shifted.get(array) ?? 0) + Math.max(array.length - index, 0) * shifts;
    run.shifted.set(array, shifted);
    if (shifted > array.length * LIST_MIN_SHIFTS) {
        list = new BlockList(array);
        run.lists.set(array, list);
        run.shifted.delete(array);
    }
    return list;
}

function closeList(array: JsonArray, run: Run): void {
    run.lists.get(array)?.close();
    run.lists.delete(array);
}

function replaceAt(parent: JsonObject | JsonArray, key: string, value: Json, run: Run | undefined): void {
    if (!Array.isArray(parent)) {
        parent[key] = value;
        return;
    }
    const list = run?.lists.get(parent);
    if (list === undefined) parent[Number(key)] = value;
    else list.set(Number(key), value);
}

function replace(target: Json | undefined, path: string, value: Json, run: Run | undefined): Json | undefined {
    const tokens = decodePointer(path);
    value = deepClone(value);

    if (tokens.length === 0) return value;

    const [parent, key] = evaluatePointer(tokens, target, true, run?.lists);

    if (key === undefined || (Array.isArray(parent) && tokens[tokens.length - 1] === "-"))
        throw new MissingError(tokens);

    replaceAt(parent, key, value, run);
    return target;
}

function collectRun(
    run: Run,
    parent: JsonObject,
    fromKey: string,
    toKey: string,
    path: string,
    patch: Maxi.Patch,
    index: number,
): void {
    const { renames, keys, values } = run;
    const prefix = path.slice(0, path.lastIndexOf("/") + 1);

    let added: Set<string> | undefined;
    for (let i = index + 1, l = patch.length; i < l; i++) {
        const op = patch[i];
        if (op.op !== "move" && op.op !== "add") return;
        const to = siblingKey(op.path, prefix);
        if (to === undefined || hasOwn(parent, to)) return;
        if (renames !== undefined) {
            added ??= new Set([toKey]);
            if (added.has(to)) return;
        }

        if (op.op === "add") {
            keys.push(to);
            values.push(deepClone(op.value));
        } else {
            const from = siblingKey(op.from, prefix);
            if (from === undefined || !hasOwn(parent, from)) return;
            const value = parent[from];
            if (value === undefined) return;
            if (renames === undefined) {
                keys.push(to);
                values.push(value);
                delete parent[from];
            } else {
                if (from >= "0" && from < ":") return;
                if (from === fromKey || renames.has(from)) return;
                renames.set(from, to);
            }
        }
        added?.add(to);
        run.last = i;
    }
}

function finishRun({ renames, keys, values }: Run, parent: JsonObject): void {
    for (let i = 0, l = keys.length; i < l; i++) parent[keys[i]] = values[i];
    keys.length = 0;
    values.length = 0;
    renames?.clear();
}

const MAX_REBUILDS = 8;
const MIN_KEYS_COPIED = 2 ** 16;

function isIndexKey(key: string): boolean {
    return String(Number(key) >>> 0) === key && key !== "4294967295";
}

function getPositions(object: JsonObject, run: Run): KeyPositions | undefined {
    if (run.rebuilds.size === 0) return undefined;
    let positions = run.positions.get(object);
    if (positions === undefined && (run.rebuilds.get(object) ?? 0) >= MAX_REBUILDS) {
        const byKey = new Map<string, number>();
        for (const key of Object.keys(object)) byKey.set(key, byKey.size);
        positions = { byKey, first: 0, last: byKey.size };
        run.positions.set(object, positions);
    }
    return positions;
}

function renameInPlace(object: JsonObject, from: string, to: string, positions: KeyPositions): void {
    const { byKey } = positions;
    const position = isIndexKey(from) ? --positions.first : (byKey.get(from) as number);
    byKey.delete(from);
    byKey.set(to, position);
    const value = object[from];
    delete object[from];
    object[to] = value;
}

function sortKeys(object: JsonObject, run: Run): void {
    const byKey = run.positions.get(object)?.byKey;
    if (byKey === undefined) return;
    run.positions.delete(object);

    const keys = Object.keys(object).filter((key) => !isIndexKey(key));
    keys.sort((a, b) => (byKey.get(a) as number) - (byKey.get(b) as number));
    const values = keys.map((key) => object[key]);
    for (const key of keys) delete object[key];
    for (let i = 0, l = keys.length; i < l; i++) setOwn(object, keys[i], values[i]);
}

function settle(value: Json | undefined, run: Run | undefined): void {
    if (run === undefined || run.positions.size + run.lists.size === 0) return;
    const stack = [value];
    while (stack.length > 0) {
        const current = stack.pop();
        if (typeof current !== "object" || current === null) continue;
        if (Array.isArray(current)) closeList(current, run);
        else sortKeys(current, run);
        for (const child of Array.isArray(current) ? current : Object.values(current)) stack.push(child);
    }
}

function siblingKey(pointer: string, prefix: string): string | undefined {
    if (pointer.lastIndexOf("/") !== prefix.length - 1 || !pointer.startsWith(prefix)) return undefined;
    const key = decodeSegment(pointer.slice(prefix.length));
    return key === "__proto__" ? undefined : key;
}

function move(
    target: Json | undefined,
    from: string,
    to: string,
    preserveKeyOrder: boolean,
    run: Run | undefined,
    patch: Maxi.Patch,
    index: number,
): Json | undefined {
    const fromTokens = decodePointer(from);
    const toTokens = decodePointer(to);

    const [fromParent, fromKey, fromValue] = evaluatePointer(fromTokens, target, true, run?.lists);

    if (fromTokens.length < toTokens.length && fromTokens.every((token, i) => token === toTokens[i])) {
        throw new MissingError(toTokens);
    }

    if (preserveKeyOrder && !Array.isArray(fromParent) && fromTokens.length === toTokens.length) {
        const [toParent, toKey] = evaluatePointer(toTokens, target, false, run?.lists);

        if (
            fromKey !== undefined &&
            toKey !== undefined &&
            fromParent === toParent &&
            (fromKey === toKey || !hasOwn(fromParent, toKey))
        ) {
            if (fromKey === toKey) return target;

            const positions = run === undefined ? undefined : getPositions(fromParent, run);
            if (positions !== undefined) {
                renameInPlace(fromParent, fromKey, toKey, positions);
                return target;
            }

            if (run !== undefined) collectRun(run, fromParent, fromKey, toKey, to, patch, index);

            const others = run?.renames?.size ? run.renames : undefined;
            const renamed: JsonObject = {};
            let keysCopied = 0;
            for (const key in fromParent) {
                keysCopied++;
                setOwn(renamed, key === fromKey ? toKey : (others?.get(key) ?? key), fromParent[key]);
            }
            if (run !== undefined) {
                finishRun(run, renamed);
                run.keysCopied += keysCopied;
                if (run.keysCopied > MIN_KEYS_COPIED) {
                    run.rebuilds.set(renamed, (run.rebuilds.get(fromParent) ?? 0) + 1);
                    run.rebuilds.delete(fromParent);
                }
            }

            const [grandParent, grandKey] = evaluatePointer(fromTokens.slice(0, -1), target, false, run?.lists);
            if (grandKey === undefined) return renamed;

            replaceAt(grandParent, grandKey, renamed, run);
            return target;
        }
    }

    if (fromKey !== undefined) removeAt(fromParent, fromKey, run);

    const [toParent, toKey] = evaluatePointer(toTokens, fromKey === undefined ? undefined : target, false, run?.lists);
    if (toKey === undefined) return fromValue;

    if (
        run !== undefined &&
        fromKey !== undefined &&
        fromParent === toParent &&
        !Array.isArray(toParent) &&
        !hasOwn(toParent, toKey)
    ) {
        collectRun(run, toParent, fromKey, toKey, to, patch, index);
        toParent[toKey] = fromValue;
        finishRun(run, toParent);
        return target;
    }

    addAt(toTokens, toParent, toKey, fromValue, run);
    return target;
}

function copy(target: Json | undefined, from: string, to: string, run: Run | undefined): Json | undefined {
    const fromTokens = decodePointer(from);
    const [, , value] = evaluatePointer(fromTokens, target, true, run?.lists);
    settle(value, run);
    return add(target, to, value, run);
}

function test(target: Json | undefined, path: string, test: Json | undefined, run?: Run): Json | undefined {
    const tokens = decodePointer(path);
    const [, , value] = evaluatePointer(tokens, target, true, run?.lists);

    if (run !== undefined && run.lists.size > 0) settle(value, run);
    if (!deepEquals(value, test)) {
        settle(value, run);
        throw new TestError(deepClone(value), test);
    }

    return target;
}

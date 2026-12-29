import { deepClone } from "./deepClone";
import { deepEquals } from "./deepEquals";
import { InvalidOperationError, MissingError, TestError } from "./error";
import { maximize, type Patch } from "./patch";
import { decodePointer, evaluatePointer } from "./pointer";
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

export function apply(target: MaybeReadonly<Json | undefined>, patch: Patch, options?: ApplyOptions): Json | undefined {
    const maxiPatch = maximize(patch);
    const numPatches = maxiPatch.length;

    const preserveKeyOrder = options?.preserveKeyOrder ?? false;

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
                result = add(result, op.path, op.value);
                break;
            case "remove":
                result = remove(result, op.path);
                break;
            case "replace":
                result = replace(result, op.path, op.value);
                break;
            case "move":
                result = move(result, op.from, op.path, preserveKeyOrder);
                break;
            case "copy":
                result = copy(result, op.from, op.path);
                break;
            case "test":
                result = test(result, op.path, op.value);
                break;
            default:
                throw new InvalidOperationError(op);
        }
    }

    return result;
}

function add(target: Json | undefined, path: string, value: Json): Json | undefined {
    const tokens = decodePointer(path);
    value = deepClone(value);

    const [parent, key] = evaluatePointer(tokens, target);
    if (key === undefined) return value;

    addAt(tokens, parent, key, value);
    return target;
}

function addAt(tokens: string[], parent: JsonObject | JsonArray, key: string, value: Json): void {
    if (Array.isArray(parent)) {
        const index = Number(key);
        if (index > parent.length) throw new MissingError(tokens);
        parent.splice(index, 0, value);
    } else {
        parent[key] = value;
    }
}

function remove(target: Json | undefined, path: string): Json | undefined {
    const tokens = decodePointer(path);

    if (tokens.length === 0) return undefined;

    const [parent, key] = evaluatePointer(tokens, target, true);
    if (key === undefined) return undefined;

    removeAt(parent, key);
    return target;
}

function removeAt(parent: JsonObject | JsonArray, key: string): void {
    if (Array.isArray(parent)) parent.splice(Number(key), 1);
    else delete parent[key];
}

function replaceAt(parent: JsonObject | JsonArray, key: string, value: Json): void {
    if (Array.isArray(parent)) parent[Number(key)] = value;
    else parent[key] = value;
}

function replace(target: Json | undefined, path: string, value: Json): Json | undefined {
    const tokens = decodePointer(path);
    value = deepClone(value);

    if (tokens.length === 0) return value;

    const [parent, key] = evaluatePointer(tokens, target, true);

    if (key === undefined || (Array.isArray(parent) && tokens[tokens.length - 1] === "-"))
        throw new MissingError(tokens);

    replaceAt(parent, key, value);
    return target;
}

function move(target: Json | undefined, from: string, to: string, preserveKeyOrder: boolean): Json | undefined {
    const fromTokens = decodePointer(from);
    const toTokens = decodePointer(to);

    const [fromParent, fromKey, fromValue] = evaluatePointer(fromTokens, target, true);

    if (preserveKeyOrder) {
        const [toParent, toKey] = evaluatePointer(toTokens, target);

        if (
            fromKey !== undefined &&
            toKey !== undefined &&
            fromParent === toParent &&
            !Array.isArray(fromParent) &&
            (fromKey === toKey || !hasOwn(fromParent, toKey))
        ) {
            if (fromKey === toKey) return target;

            const renamed: JsonObject = {};
            for (const key in fromParent) setOwn(renamed, key === fromKey ? toKey : key, fromParent[key]);

            const [grandParent, grandKey] = evaluatePointer(fromTokens.slice(0, -1), target);
            if (grandKey === undefined) return renamed;

            replaceAt(grandParent, grandKey, renamed);
            return target;
        }
    }

    if (fromKey !== undefined) removeAt(fromParent, fromKey);

    const [toParent, toKey] = evaluatePointer(toTokens, fromKey === undefined ? undefined : target);
    if (toKey === undefined) return fromValue;

    addAt(toTokens, toParent, toKey, fromValue);
    return target;
}

function copy(target: Json | undefined, from: string, to: string): Json | undefined {
    const fromTokens = decodePointer(from);
    const [, , value] = evaluatePointer(fromTokens, target, true);
    return add(target, to, value);
}

function test(target: Json | undefined, path: string, test: Json | undefined): Json | undefined {
    const tokens = decodePointer(path);
    const [, , value] = evaluatePointer(tokens, target, true);

    if (!deepEquals(value, test)) throw new TestError(deepClone(value), test);

    return target;
}

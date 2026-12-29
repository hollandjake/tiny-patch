import { deepClone } from "./deepClone";
import { deepEquals } from "./deepEquals";
import { InvalidOperationError, MissingError, TestError } from "./error";
import { maximize, type Patch } from "./patch";
import { decodePointer, evaluatePointer } from "./pointer";
import type { Json, JsonObject, MaybeReadonly } from "./types";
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

    let result = deepClone(target);

    if (numPatches === 0) return result;

    const preserveKeyOrder = options?.preserveKeyOrder ?? false;

    for (let i = 0, l = numPatches; i < l; i++) {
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

    const [obj, key] = evaluatePointer(tokens, target);

    return addAt(target, tokens, obj, key, value);
}

function addAt(
    target: Json | undefined,
    tokens: string[],
    obj: Json | undefined,
    key: string | number | undefined,
    value: Json,
): Json | undefined {
    if (tokens.length === 0 && key === undefined) return value;

    if (Array.isArray(obj)) {
        if (Number(key) > obj.length) throw new MissingError(tokens);
        obj.splice(key as number, 0, value);
    } else {
        obj![key as keyof typeof obj] = value as never;
    }

    return target;
}

function remove(target: Json | undefined, path: string): Json | undefined {
    const tokens = decodePointer(path);

    if (tokens.length === 0) return undefined;

    const [obj, key] = evaluatePointer(tokens, target, true);

    return removeAt(target, tokens, obj, key);
}

function removeAt(
    target: Json | undefined,
    tokens: string[],
    obj: Json | undefined,
    key: string | number | undefined,
): Json | undefined {
    if (tokens.length === 0) return undefined;

    if (Array.isArray(obj)) {
        obj.splice(key as number, 1);
    } else {
        delete obj?.[key as never];
    }

    return target;
}

function replace(target: Json | undefined, path: string, value: Json): Json | undefined {
    const tokens = decodePointer(path);
    value = deepClone(value);

    if (tokens.length === 0) return value;

    const [obj, key] = evaluatePointer(tokens, target, true);

    if (tokens[tokens.length - 1] === "-") throw new MissingError(tokens);

    obj![key as keyof typeof obj] = value as never;

    return target;
}

function move(target: Json | undefined, from: string, to: string, preserveKeyOrder: boolean): Json | undefined {
    const fromTokens = decodePointer(from);
    const toTokens = decodePointer(to);

    const [fromParent, fromKey, fromValue] = evaluatePointer(fromTokens, target, true);

    if (preserveKeyOrder) {
        const [toParent, toKey] = evaluatePointer(toTokens, target);

        if (
            fromParent &&
            fromParent === toParent &&
            typeof fromParent === "object" &&
            !Array.isArray(fromParent) &&
            typeof fromKey === "string" &&
            typeof toKey === "string" &&
            (fromKey === toKey || !hasOwn(fromParent, toKey))
        ) {
            if (fromKey === toKey) return target;

            const renamed: JsonObject = {};
            for (const key in fromParent) setOwn(renamed, key === fromKey ? toKey : key, fromParent[key] as Json);

            if (fromTokens.length === 1) return renamed;

            const [grandParent, grandKey] = evaluatePointer(fromTokens.slice(0, -1), target);
            grandParent![grandKey as keyof typeof grandParent] = renamed as never;
            return target;
        }
    }

    const removed = removeAt(target, fromTokens, fromParent, fromKey);

    const [toParent, toKey] = evaluatePointer(toTokens, removed);

    return addAt(removed, toTokens, toParent, toKey, fromValue);
}

function copy(target: Json | undefined, from: string, to: string): Json | undefined {
    const fromTokens = decodePointer(from);
    const [, , value] = evaluatePointer(fromTokens, target, true);
    return add(target, to, value);
}

function test(target: Json | undefined, path: string, test: Json | undefined): Json | undefined {
    const tokens = decodePointer(path);
    const [, , value] = evaluatePointer(tokens, target, true);

    if (!deepEquals(value, test)) throw new TestError(value, test);

    return target;
}

import type { BlockList } from "./blockList";
import { MissingError, PointerError, toText } from "./error";
import type { Json, JsonArray, JsonObject } from "./types";
import { hasOwn } from "./utils";

const TILDE = 126;
const SLASH = 47;

export function checkPointer(ptr: string): void {
    if (ptr !== "" && ptr.charCodeAt(0) !== SLASH) {
        throw new PointerError(`Invalid pointer '${ptr}', must be empty or start with '/'`);
    }
}

export function decodePointer(ptr: string): string[] {
    checkPointer(ptr);
    if (ptr === "") return [];

    const tokens: string[] = [];
    let start = 1;
    for (let end = ptr.indexOf("/", start); end !== -1; end = ptr.indexOf("/", start)) {
        tokens.push(decodeSegment(ptr.slice(start, end)));
        start = end + 1;
    }
    tokens.push(decodeSegment(ptr.slice(start)));
    return tokens;
}

export function decodeSegment(str: string) {
    if (str.indexOf("~") !== -1) {
        return str.replace(/~1/g, "/").replace(/~0/g, "~");
    }
    return str;
}

export function encodePointer(tokens: string[]) {
    let out = "";
    for (let i = 0, l = tokens.length; i < l; i++) {
        out += `/${encodeSegment(tokens[i] as string)}`;
    }
    return out;
}

export function encodeSegment(str: string) {
    const len = str.length;
    let hasTilde = false;
    let hasSlash = false;
    for (let i = 0; i < len; i++) {
        const c = str.charCodeAt(i);
        if (c === TILDE) hasTilde = true;
        else if (c === SLASH) hasSlash = true;
    }
    if (!hasTilde && !hasSlash) return str;

    if (hasTilde) str = str.replace(/~/g, "~0");
    if (hasSlash) str = str.replace(/\//g, "~1");
    return str;
}

export function depth(ptr: string): number {
    let count = 0;
    for (let i = ptr.indexOf("/"); i !== -1; i = ptr.indexOf("/", i + 1)) count++;
    return count;
}

export function isInside(ptr: string, ancestor: string): boolean {
    if (ptr.charCodeAt(ancestor.length) === SLASH && ptr.startsWith(ancestor)) return true;
    if (ancestor.indexOf("~") === -1) return false;
    const tokens = decodePointer(ptr);
    const ancestors = decodePointer(ancestor);
    return ancestors.length < tokens.length && ancestors.every((token, i) => token === tokens[i]);
}

export type OpenLists = Map<JsonArray, BlockList>;

type Root<V> = [parent: Json | undefined, key: undefined, value: V];
type Member<V> = [parent: JsonObject | JsonArray, key: string, value: V];

export function evaluatePath(
    path: string,
    a: Json | undefined,
    existCheck: true,
    lists?: OpenLists,
): Root<Json> | Member<Json>;
export function evaluatePath(
    path: string,
    a: Json | undefined,
    existCheck?: boolean,
    lists?: OpenLists,
): Root<Json | undefined> | Member<Json | undefined>;
export function evaluatePath(
    path: string,
    a: Json | undefined,
    existCheck?: boolean,
    lists?: OpenLists,
): Root<Json | undefined> | Member<Json | undefined> {
    let parent: JsonObject | JsonArray | undefined;
    let key: string | undefined;
    let value = a;

    checkPointer(path);
    const escaped = path.indexOf("~") !== -1;
    let start = 1;
    while (start <= path.length) {
        if (value === undefined || value === null) throw new MissingError(decodePointer(path));

        let end = path.indexOf("/", start);
        if (end === -1) end = path.length;
        key = path.slice(start, end);
        if (escaped) key = decodeSegment(key);
        start = end + 1;
        if (typeof value !== "object") throw new PointerError(`Invalid key '${key}' for ${value}`);

        parent = value;
        if (Array.isArray(parent)) {
            const list = lists === undefined || lists.size === 0 ? undefined : lists.get(parent);
            const length = list === undefined ? parent.length : list.length;
            const arrayKey = key === "-" ? length - (existCheck ? 1 : 0) : Number(key);
            if (key === "-") {
                key = String(arrayKey);
            } else {
                if (!(arrayKey >= 0) || arrayKey % 1 !== 0 || String(arrayKey) !== key) {
                    if (lists !== undefined) {
                        for (const open of lists.values()) open.close();
                        lists.clear();
                    }
                    throw new PointerError(`Invalid key '${key}' for ${toText(parent)}`);
                }
                if (existCheck && arrayKey >= length) throw new MissingError(decodePointer(path));
            }
            value = list === undefined ? parent[arrayKey] : list.get(arrayKey);
        } else {
            if (key === "__proto__")
                throw new PointerError(`Forbidden key '__proto__' in pointer '${decodePointer(path)}'`);
            if (existCheck && !hasOwn(parent, key)) throw new MissingError(decodePointer(path));
            value = parent[key];
        }
    }

    if (existCheck && value === undefined) throw new MissingError(decodePointer(path));

    return parent === undefined || key === undefined ? [a, undefined, value] : [parent, key, value];
}

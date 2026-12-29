import { MissingError, PointerError } from "./error";
import type { Json } from "./types";
import { hasOwn } from "./utils";

const TILDE = 126;
const SLASH = 47;

export function decodePointer(ptr: string): string[] {
    const parts = ptr.split("/");
    if (parts[0] !== "") throw new PointerError(`Invalid pointer '${ptr}', must be empty or start with '/'`);

    const tokens: string[] = [];
    for (let i = 1, l = parts.length; i < l; i++) {
        const part = parts[i] as string;
        if (part) tokens.push(decodeSegment(part));
    }
    return tokens;
}

export function decodeSegment(str: string) {
    if (str.indexOf("~") !== -1) {
        return str.replaceAll("~1", "/").replaceAll("~0", "~");
    }
    return str;
}

export function encodePointer(tokens: string[]) {
    let out = "";
    for (let i = 0, l = tokens.length; i < l; i++) {
        out += `/${encodeSegment(tokens[i] as string)}`;
    }
    return out === "" ? "/" : out;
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

    if (hasTilde) str = str.replaceAll("~", "~0");
    if (hasSlash) str = str.replaceAll("/", "~1");
    return str;
}

export function evaluatePointer(
    tokens: string[],
    a: Json | undefined,
    existCheck?: boolean,
): [parent: Json | undefined, key: string | number | undefined, value: Json] {
    let parent = a;
    let key: string | number | undefined;
    let value = a;

    for (let i = 0, l = tokens.length; i < l; i++) {
        parent = value;
        if (parent === undefined || parent === null) throw new MissingError(tokens);

        if (typeof parent !== "object") throw new PointerError(`Invalid key '${tokens[i]}' for ${parent}`);

        key = tokens[i];
        if (key === "-") {
            if (Array.isArray(parent)) {
                const arrayKey = existCheck ? parent.length - 1 : parent.length;
                value = parent[arrayKey];
                key = String(arrayKey);
            } else {
                throw new PointerError(`Invalid key '-' for ${parent}`);
            }
        } else if (Array.isArray(parent)) {
            const arrayKey = Number(key);
            if (!(arrayKey >= 0) || arrayKey % 1 !== 0 || String(arrayKey) !== key) {
                throw new PointerError(`Invalid key '${key}' for ${parent}`);
            }
            if (existCheck && arrayKey >= parent.length) throw new MissingError(tokens);
            value = parent[arrayKey];
        } else {
            if (key === "__proto__") throw new PointerError(`Forbidden key '__proto__' in pointer '${tokens}'`);
            if (existCheck && !hasOwn(parent, key)) throw new MissingError(tokens);
            value = parent[key as never];
        }
    }

    if (existCheck && value === undefined) throw new MissingError(tokens);

    return [parent, key, value as Json];
}

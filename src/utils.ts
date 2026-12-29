import type { Json, JsonObject } from "./types";

// Unbound Object.prototype.hasOwnProperty.call(...) measured faster than both `in` (which also
// walks the prototype chain, doing unnecessary work here since we only care about own keys) and
// Object.hasOwn in Bun's JavaScriptCore.
const objectHasOwnProperty = Object.prototype.hasOwnProperty;
export function hasOwn(obj: object, key: string | number): boolean {
    return objectHasOwnProperty.call(obj, key);
}

/**
 * Sets an own property. Plain assignment to `__proto__` would change the object's prototype instead
 * of adding the key, so that one key has to be defined explicitly.
 */
export function setOwn(obj: JsonObject, key: string, value: Json): void {
    if (key === "__proto__") {
        Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
    } else {
        obj[key] = value;
    }
}

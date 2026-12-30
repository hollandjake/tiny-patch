import type { Json, JsonObject } from "./types";

const objectHasOwnProperty = Object.prototype.hasOwnProperty;
export function hasOwn(obj: object, key: string | number): boolean {
    return objectHasOwnProperty.call(obj, key);
}

const EMPTY = {};
export function hasInheritedKeys(): boolean {
    for (const _ in EMPTY) return true;
    return false;
}

export function setOwn(obj: JsonObject, key: string, value: Json): void {
    if (key === "__proto__") {
        Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
    } else {
        obj[key] = value;
    }
}

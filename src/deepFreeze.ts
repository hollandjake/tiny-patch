import type { DeepReadonly } from "./types";

export function deepFreeze<T>(o: T): DeepReadonly<T> {
    if (o === null || typeof o !== "object") return Object.freeze(o) as DeepReadonly<T>;

    const stack: object[] = [o];
    const seen = new Set<object>();

    while (stack.length > 0) {
        const current = stack.pop()!;
        if (seen.has(current)) continue;

        seen.add(current);
        Object.freeze(current);

        const values = Object.values(current);
        for (const value of values) {
            if (value !== null && typeof value === "object") stack.push(value);
        }
    }

    return o as DeepReadonly<T>;
}

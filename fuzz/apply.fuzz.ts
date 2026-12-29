import { expect } from "bun:test";
import * as fc from "fast-check";
import {
    apply,
    InvalidOperationError,
    InvalidPatchError,
    minify,
    MissingError,
    type Patch,
    PointerError,
    TestError,
} from "../src";
import { applyReference, type Change, change, fuzz, json, longListChange, operation } from "./setup";

const LIBRARY_ERRORS = [InvalidOperationError, InvalidPatchError, MissingError, PointerError, TestError];

const matchesReference = ({ from, patch, to }: Change, preserveKeyOrder: boolean) => {
    const before = JSON.stringify([from, patch]);

    expect(apply(from, patch, { preserveKeyOrder })).toEqual(to);
    expect(apply(from, minify(patch), { preserveKeyOrder })).toEqual(to);
    expect(JSON.stringify([from, patch])).toBe(before);
};

fuzz(
    "apply gives the same result as rfc6902",
    fc.property(change, (input) => matchesReference(input, false)),
);

fuzz(
    "apply with preserveKeyOrder gives the same result as rfc6902",
    fc.property(change, (input) => matchesReference(input, true)),
);

fuzz(
    "apply on long lists gives the same result as rfc6902",
    fc.property(longListChange, fc.boolean(), matchesReference),
);

const strictOperation = operation.filter((op) =>
    [op.path, "from" in op ? op.from : ""].every((path) => !path.split("/").includes("-")),
);

fuzz(
    "apply rejects what rfc6902 rejects",
    fc.property(json, strictOperation, (document, op) => {
        if (!applyReference(structuredClone(document), op)) expect(() => apply(document, [op])).toThrow();
    }),
);

const anyPointer = fc.oneof(fc.constantFrom("", "/", "-", "/-", "/a", "/0", "/__proto__", "/01", "/~"), json);
const malformedOperation = fc.oneof(
    json,
    fc.record(
        {
            op: fc.constantFrom("add", "remove", "replace", "move", "copy", "test"),
            path: anyPointer,
            from: anyPointer,
            value: json,
        },
        { requiredKeys: [], noNullPrototype: true },
    ),
    fc.tuple(fc.constantFrom("+", "-", "~", ">", "^", "?"), anyPointer, fc.oneof(anyPointer, json)),
);

fuzz(
    "apply only throws its own errors for malformed patches",
    fc.property(
        json,
        fc.oneof(json, fc.array(malformedOperation)),
        fc.boolean(),
        (document, patch, preserveKeyOrder) => {
            try {
                apply(document, patch as unknown as Patch, { preserveKeyOrder });
            } catch (error) {
                if (!LIBRARY_ERRORS.some((type) => error instanceof type)) throw error;
            }
        },
    ),
);

import { describe, expect, test } from "bun:test";
import specCases from "json-patch-test-suite/spec_tests.json";
import cases from "json-patch-test-suite/tests.json";
import { apply } from "./apply";
import { minify, type Patch } from "./patch";
import type { Json } from "./types";

interface Case {
    comment?: string;
    doc: Json;
    patch: Patch;
    expected?: Json;
    error?: string;
    disabled?: boolean;
}

describe.each([
    ["spec_tests.json", specCases],
    ["tests.json", cases],
])("json-patch-tests: %s", (_, suite) => {
    (suite as unknown as Case[]).forEach(({ comment, doc, patch, expected, error, disabled }, i) => {
        test.skipIf(disabled === true)(`${i}: ${comment ?? error ?? JSON.stringify(patch)}`, () => {
            for (const preserveKeyOrder of [false, true]) {
                const run = () => apply(doc, patch, { preserveKeyOrder });
                if (error !== undefined) {
                    expect(run).toThrow();
                    continue;
                }
                const result = run();
                if (expected !== undefined) expect(result).toEqual(expected);
                expect(apply(doc, minify(patch), { preserveKeyOrder })).toEqual(result as Json);
            }
        });
    });
});

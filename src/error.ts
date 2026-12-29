import type { Maxi } from "./patch";

export class PointerError extends Error {}

export class MissingError extends Error {
    declare tokens: string[];

    constructor(tokens: string[]) {
        super(`Value required at path: '${tokens}'`);
        this.tokens = tokens;
        this.name = "MissingError";
    }
}

export class TestError extends Error {
    declare actual: unknown;
    declare expected: unknown;

    constructor(actual: unknown, expected: unknown) {
        super(`Test failed: '${actual}' !== '${expected}'`);
        this.actual = actual;
        this.expected = expected;
        this.name = "TestError";
    }
}

export class InvalidOperationError extends Error {
    declare op: Maxi.Op;

    constructor(op: Maxi.Op) {
        super(`Invalid operation: '${JSON.stringify(op)}'`);
        this.op = op;
        this.name = "InvalidOperationError";
    }
}

export class InvalidPatchError extends Error {
    declare patch: unknown;

    constructor(patch: unknown) {
        super(`Invalid patch: '${patch}'`);
        this.patch = patch;
        this.name = "InvalidPatchError";
    }
}

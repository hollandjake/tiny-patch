import { numAsFloat, numAsInt } from "./hash";

const DIGIT_0 = 48;
const DIGIT_9 = 57;
const MAX_INDEX_LENGTH = 17;
const MANTISSA_BITS = 0xfffff;

export class ValueMap<V> {
    declare private readonly salt: number;
    declare private readonly entries: Map<unknown, V>;
    declare private decimals: Map<number, V> | undefined;

    constructor() {
        this.salt = (Math.random() * 2 ** 32) | 0;
        this.entries = new Map();
        this.decimals = undefined;
    }

    get(value: unknown): V | undefined {
        return isDecimal(value) ? this.decimals?.get(this.scramble(value)) : this.entries.get(this.keyOf(value));
    }

    set(value: unknown, entry: V): void {
        if (isDecimal(value)) {
            this.decimals ??= new Map();
            this.decimals.set(this.scramble(value), entry);
        } else {
            this.entries.set(this.keyOf(value), entry);
        }
    }

    private keyOf(value: unknown): unknown {
        if (typeof value === "number") return Math.imul(value ^ this.salt, this.salt | 1);
        if (typeof value !== "string") return value;
        const first = value.charCodeAt(0);
        const isIndex = first >= DIGIT_0 && first <= DIGIT_9 && value.length < MAX_INDEX_LENGTH;
        return isIndex || first === 0 ? `\0${value}` : value;
    }

    private scramble(value: number): number {
        if (!Number.isFinite(value)) return value;
        numAsFloat[0] = value;
        numAsInt[0] ^= this.salt & MANTISSA_BITS;
        numAsInt[1] ^= (this.salt >>> 12) & MANTISSA_BITS;
        return numAsFloat[0];
    }
}

function isDecimal(value: unknown): value is number {
    return typeof value === "number" && (value | 0) !== value;
}

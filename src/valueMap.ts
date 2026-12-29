import { numAsFloat, numAsInt } from "./hash";

const DIGIT_0 = 48;
const DIGIT_9 = 57;
const MAX_INDEX_LENGTH = 17;
const MAX_PLAIN_SIZE = 64;
const MANTISSA_BITS = 0xfffff;

export class ValueMap<V> {
    declare private salt: number;
    declare private entries: Map<unknown, V>;
    declare private decimals: Map<unknown, V>;

    constructor() {
        this.salt = 0;
        this.entries = new Map();
        this.decimals = this.entries;
    }

    get(value: unknown): V | undefined {
        if (this.salt === 0) return this.entries.get(value);
        return isDecimal(value) ? this.decimals.get(this.scramble(value)) : this.entries.get(this.keyOf(value));
    }

    set(value: unknown, entry: V): boolean {
        const isPlain = this.salt === 0;
        const isDecimalKey = !isPlain && isDecimal(value);
        const map = isDecimalKey ? this.decimals : this.entries;
        const { size } = map;
        map.set(isPlain ? value : isDecimalKey ? this.scramble(value as number) : this.keyOf(value), entry);
        if (isPlain && size >= MAX_PLAIN_SIZE) this.protect();
        return map.size === size;
    }

    private protect(): void {
        const plain = this.entries;
        this.salt = (Math.random() * 2 ** 32) | 1;
        this.entries = new Map();
        this.decimals = new Map();
        plain.forEach((entry, value) => {
            this.set(value, entry);
        });
    }

    private keyOf(value: unknown): unknown {
        if (typeof value === "number") return Math.imul(value ^ (this.salt >>> 1), this.salt);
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

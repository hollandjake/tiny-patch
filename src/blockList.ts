import type { Json, JsonArray } from "./types";

const BLOCK_LENGTH = 1024;

export class BlockList {
    declare length: number;
    declare private readonly array: JsonArray;
    declare private readonly blocks: JsonArray[];
    declare private block: number;

    constructor(array: JsonArray) {
        this.array = array;
        this.length = array.length;
        this.blocks = [];
        this.block = 0;
        for (let i = 0; i < array.length; i += BLOCK_LENGTH) this.blocks.push(array.slice(i, i + BLOCK_LENGTH));
        array.length = 0;
    }

    get(index: number): Json | undefined {
        const offset = this.locate(index);
        return this.blocks[this.block][offset];
    }

    set(index: number, value: Json): void {
        const offset = this.locate(index);
        this.blocks[this.block][offset] = value;
    }

    insert(index: number, value: Json): void {
        const offset = this.locate(index);
        const block = this.blocks[this.block];
        block.splice(offset, 0, value);
        this.length++;
        if (block.length > BLOCK_LENGTH * 2) this.blocks.splice(this.block + 1, 0, block.splice(BLOCK_LENGTH));
    }

    remove(index: number): void {
        const offset = this.locate(index);
        const block = this.blocks[this.block];
        block.splice(offset, 1);
        this.length--;
        if (block.length === 0 && this.blocks.length > 1) this.blocks.splice(this.block, 1);
    }

    close(): void {
        for (const block of this.blocks) for (const value of block) this.array.push(value);
    }

    private locate(index: number): number {
        const { blocks } = this;
        let block = 0;
        while (block < blocks.length - 1 && index >= blocks[block].length) index -= blocks[block++].length;
        this.block = block;
        return index;
    }
}

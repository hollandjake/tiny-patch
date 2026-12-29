# Hand-optimised hot paths

Speed is a goal of this library, so some code is less idiomatic than it could be. Each choice below was measured when it was written. Measure again with `bun run bench` before simplifying one.

- **Cloning:** arrays start from `slice()` (up to 1.7x faster for primitives). `__proto__` is checked inline, because calling `setOwn` for every key was 15-50% slower.
- **Applying:** leading `test` operations run before the target is copied, because they only read it. A failed test on 1,000 rows was 18x faster. `TestError` copies the value it reports, so it never exposes the caller's own object.
- **Sorting:** up to 128 entries use insertion sort, which beat the built-in sort by 2-4x at 64 and lost to it from about 200.
- **Hash order:** arrays are sorted as indices into a `Uint32Array` of hashes (5-10% faster than sorting objects). It has to be unsigned, or large hashes would sort as negative numbers.
- **Remove operations:** while diffing they carry the removed value, to find moves. They are then replaced by new objects instead of using `delete`, which leaves V8 with slow objects (removing 1,000 keys: `diff` 2x and `JSON.stringify` of the patch 2.3x faster on Node, no change on Bun).
- **Numbers:** hashed from their two 32-bit halves through a shared buffer (9x faster than hashing their text). `-0` is stored as `0`, because the two are equal.
- **Pointers:** segments are scanned once for `~` and `/` before escaping (2x faster for short keys), and `replaceAll` with a string beat a regex by 25-30%.
- **Early exits:** `deepEquals` and `diff` return at once for the same reference, and `diff` compares two arrays before hashing them, because most nested arrays in real documents are unchanged. Object members are checked before their path is built.
- **Copy sources:** `diff` gathers and hashes unchanged values only when an object gains a key (about 3x faster for parsed documents that gain none). Values already recorded from arrays go after them, so the source does not depend on when this happens.
- **Small lists:** unchanged paths are kept in arrays and searched in order, because there are too few of them to repay a `Map`.
- **Own keys:** `hasOwnProperty.call` was faster than `Object.hasOwn` and `in` on JavaScriptCore.

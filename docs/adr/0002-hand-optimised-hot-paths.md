# Hand-optimised hot paths

Speed is a goal of this library, so some code is less idiomatic than it could be. Each choice below was measured when it was written. Measure again with `bun run bench` before simplifying one.

- **Cloning:** arrays start from `slice()` (up to 1.7x faster for primitives). `__proto__` is checked inline, because calling `setOwn` for every key was 15-50% slower.
- **Applying:** leading `test` operations run before the target is copied, because they only read it. A failed test on 1,000 rows was 18x faster. `TestError` copies the value it reports, so it never exposes the caller's own object.
- **Comparing:** `deepEquals` walks the keys of both objects side by side and only looks a key up once their order differs. It recurses only into objects and arrays, not for each primitive. Together 1.3-1.9x faster on equal documents.
- **Sorting:** up to 128 entries use insertion sort, which beat the built-in sort by 2-4x at 64 and lost to it from about 200.
- **Hash order:** arrays are sorted as indices into a `Uint32Array` of hashes (5-10% faster than sorting objects). It has to be unsigned, or large hashes would sort as negative numbers.
- **Remove operations:** while diffing they carry the removed value, to find moves. They are then replaced by new objects instead of using `delete`, which leaves V8 with slow objects (removing 1,000 keys: `diff` 2x and `JSON.stringify` of the patch 2.3x faster on Node, no change on Bun).
- **Numbers:** hashed from their two 32-bit halves through a shared buffer (9x faster than hashing their text). `-0` is stored as `0`, because the two are equal.
- **Pointers:** segments are scanned once for `~` and `/` before escaping (2x faster for short keys), and `replaceAll` with a string beat a regex by 25-30%.
- **Early exits:** `deepEquals` and `diff` return at once for the same reference, and `diff` compares two arrays before hashing them, because most nested arrays in real documents are unchanged. Object members are checked before their path is built.
- **Copy sources:** `diff` gathers and hashes unchanged values only when an object gains a key (about 3x faster for parsed documents that gain none). Values already recorded from arrays go after them, so the source does not depend on when this happens.
- **Small lists:** unchanged paths are kept in arrays and searched in order for the first 64 lookups. Only then does `diff` build a `Map`, which made diffs with few lookups 4-15% slower on Node and only paid off after 32-128 lookups in 100 or more unchanged paths. The first path with a hash wins, and `NaN` never matches.
- **Removed values:** `diff` keeps a `Set` of them, because an added key can only become a `move` if its value is in there. This skips searching the patch for every added key (filling an empty object with 10,000 keys: over 40x faster).
- **Renames:** with `preserveKeyOrder`, consecutive renames in one object share a single rebuild (70x faster for 1,000 keys). Only a plain rename of an untouched key to an unused one joins the run. Renaming from an integer-like key ends it, because those keys always come first and each rebuild would move the new key. Siblings are matched on `path`, since `-` in `from` can mean an existing array element.
- **Array copies:** the first 32 lookups scan the operations, which is faster for short arrays, and later ones use a `Map`. Only an `add` looks up, and operations are merged before that, so the `Map` never holds one that is gone.
- **Array positions:** up to 32 applied operations are replayed for each element, which beat a tree for short arrays by up to 20%. After that a Fenwick tree counts the handled old elements before an index, so reordering stays close to linear.
- **Own keys:** `hasOwnProperty.call` was faster than `Object.hasOwn` and `in` on JavaScriptCore.

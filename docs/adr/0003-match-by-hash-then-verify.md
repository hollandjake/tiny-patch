# Match by hash, then verify

`diff` finds moved and copied values by comparing hashes, which turns array matching into one pass over two sorted lists instead of comparing every pair. A match is only a candidate: `diff` compares the two values with `deepEquals` and adds any differences to the patch. This makes hash collisions harmless, and lets a custom `hash` match by identity, such as an `id`, even when the content changed.

## Consequences

- Equal values must hash the same, so object keys are combined with XOR, which ignores their order. Unequal values may share a hash.
- The default hash never guesses an identity from fields such as `id`. Callers opt in with `DiffOptions.hash`.
- Hashes are cached by reference for one `diff` call only. Keeping them longer would return stale hashes for values that the caller changed in between.

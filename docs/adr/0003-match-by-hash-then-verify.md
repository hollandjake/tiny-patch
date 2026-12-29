# Match by hash, then verify

`diff` finds moved and copied values by comparing hashes, which turns array matching into one pass over two sorted lists instead of comparing every pair. A match is only a candidate: `diff` compares the two values with `deepEquals` and adds any differences to the patch. So values that share a hash can make a patch longer, but not wrong, and a custom `hash` can match by identity, such as an `id`, even when the content changed.

## Consequences

- Equal values must hash the same, so the hashes of an object's members are added up, which ignores their order. Unequal values may share a hash.
- Each member is scrambled before it is added. Without that, `{x:1,y:1}` and `{x:2,y:2}` shared a hash, and removing 5 of 200 similar comments took 3,932 bytes instead of 147. Arrays also hash where they end, or `[[1,2]]` would match `[[1],2]`.
- `diff` does not use the numbers of the exported `hash`, which are part of the public API. Its own hash scrambles each nested value before adding it, or `{"y":[0,true]}` would match `{"x":[0,false]}`. For 181,000 small nested values it had 5 collisions, about as many as chance gives.
- Collisions still happen, mostly between short strings (`"b6"` and `"dp"`), so code here must not treat them as too rare to matter.
- The added differences can end up between two operations that would otherwise be merged into one, such as a `remove` and an `add`. They are only merged when the first is still the last operation in the patch.
- The default hash never guesses an identity from fields such as `id`. Callers opt in with `DiffOptions.hash`.
- Hashes are cached by reference for one `diff` call only. Keeping them longer would return stale hashes for values that the caller changed in between.
- Elements that line up are matched by content, not by hash (ADR 0002). A custom `hash` always decides how elements match, so it turns that shortcut off.
- A value that only shares a hash with the default `hash` is added, not copied and corrected. With a custom `hash`, each source is corrected in a copy once at most. Otherwise 300 elements with one `id`, the first of them large, turned 6 kB of input into a 3 MB patch.

# Patches apply in sequence

Each operation in a patch sees the document as the previous ones left it, so `diff` only refers to a position once it is settled.

- An array records its unchanged elements after it has been diffed, because other elements can't copy from a position that is still moving.
- Turning a `remove` into a `move` delays the removal, so it is only done when no operation in between touches that value or shifts it.
- `move` looks up its target after removing the source, because the removal can shift the indices in the target path.
- Filling an empty array is a `replace`. An `add` would insert a new element when the parent is an array too.
- When only one side is an array, the value is replaced as a whole.

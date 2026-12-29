# Patches apply in sequence

Each operation in a patch sees the document as the previous ones left it, so `diff` only refers to a position once it is settled.

- An array records its unchanged elements after it has been diffed, because other elements can't copy from a position that is still moving.
- Turning a `remove` into a `move` delays the removal, so it is only done when no operation in between touches that value or shifts it.
- `move` looks up its target after removing the source, because the removal can shift the indices in the target path.
- Filling an empty array is a `replace`. An `add` would insert a new element when the parent is an array too.
- When only one side is an array, the value is replaced as a whole.

## Why the array indices are right

`transformArray` plans one operation per element and applies them in order of index: for an `add` or `move` the index in the new array, for a `remove` the index in the old one. At the same index, `move` comes before `remove`, and `remove` before `add`.

Every new index has exactly one `add` or `move`. So once all operations before index `i` are applied, the first `i` elements are final, and all old elements still waiting for their operation come after them, in their original order. Applying the operations at `i` keeps this true for `i + 1`. It follows that:

- An insertion at `i` always shifts every waiting element by one.
- A `move` always takes its element from after its target, or leaves it where it is. It shifts only the waiting elements before its old position.
- A copy always comes from a final position.
- A waiting element sits at the number of final elements, plus its old index, minus the handled old elements before it.

Two operations are merged only when they are next to each other in the patch, so nothing can have changed in between. Moving an element from `x + 1` to `x` and then removing `x + 1` is the same as removing `x`. Removing at `x` and then adding at `x` is the same as replacing `x`.

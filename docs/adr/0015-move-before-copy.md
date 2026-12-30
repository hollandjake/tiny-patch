# Move before copy

When an object gains a key, `diff` first looks for an equal value that was removed and turns that removal into a `move`. Only if there is none does it look for an unchanged value to `copy`. Renaming a key is one operation that way, also when the same value exists elsewhere. Before, that gave a `remove` and a `copy`.

For 30,000 random pairs of small objects, patches got 1.2% shorter in total, and none got longer. The dataset documents have the same patches as before.

The published JDR algorithm also tries `move` first. Its JavaScript code tries `copy` first, and this library started with that order.

## Consequences

- If a custom `hash` matches values that are not equal, the order is: move an equal value, copy an equal value, move and edit, copy and edit, add. An equal value never needs more than one other operation, which removes the old one, while edits can need many. For 1,000 objects of 13 fields, copying took 1.1 ms in `diff` and 0.9 ms in `apply` on Node, however many fields differed. Moving and editing took 1.0 and 0.8 ms for 1 field, but 1.7 and 1.9 ms and a 7x larger patch for 10.
- If several added keys have the same value, each removed one is moved once and the other keys are copied.
- A removal that can't wait, because a later operation changes something around it, can't become a move. The value is then copied or added.
- Unchanged values are only gathered when a value has no move. Renaming one key next to 1,000 rows is 2.5x faster that way. The source of a copy doesn't depend on when this happens: it is always the first unchanged object member, or else the first element of an array that was already compared.
- Many simple values that are all equal take longer, because each one is now a move: 1,000 renamed flags take 1.4x as long on Node and 1.5x on Bun, for a patch that is 39% shorter.
- An earlier operation with the same value used to prevent a move, for example when another key was set to `1` and a removed `1` came back under a new key. Nothing needed that rule, so it is gone.

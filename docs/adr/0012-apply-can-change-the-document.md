# `apply` can change the document itself

`apply` copies the whole document first, so a small patch on a large document mostly pays for the copy. With `mutate: true` it changes the caller's document instead. On the dataset on Node, that made `apply` 1.5x (Xignite), 3x (Stackoverflow) and 7.5x (Twitter) faster. Xignite gains least, because its patches have 113 operations on average, and those take longer than the copy.

It is an option and not the default, because existing callers rely on their document staying as it is.

## Consequences

- The document and every object in it stay the same objects. With `preserveKeyOrder`, a renamed key therefore empties and refills its object, where a copy gets a new one. This costs about the same for a single run of renames, but 1,000 renames with a `test` after each are 1.8x slower than with a copy.
- An operation on the root can't turn the caller's value into another one, so callers have to use the returned value.
- A failed patch is not undone, because that needs a copy or a log of every change. The operations before the failed one stay, and the failed one changes nothing. For that, `move` puts an array element back if its target is invalid, and checks the target before removing an object member.
- Long arrays that were split into blocks are put back together when an operation fails too. Otherwise the caller's array would be empty.
- Values from the patch are still copied. Otherwise a later operation or the caller could change the patch through the document. `reusePatchValues` turns that off. It is an option of its own, because letting `apply` change the document does not mean the patch may change too. Values that a `copy` operation takes from the document are always copied.
- The fuzz tests compare the changed document with the copied one, also after a failed operation.

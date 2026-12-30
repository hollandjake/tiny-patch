# Shortcuts that earn their place

Code that is only there for speed or for shorter patches stays if removing it makes something measurably worse. If nothing gets worse, it goes. [0002](0002-hand-optimised-hot-paths.md) explains most of these choices. This record covers the ones that had no explanation, and what was removed because it had no effect.

Each one was taken out on its own and compared with the full code: with the tests, on 12,000 random pairs of lists for patch size, and on real and generated documents for speed. The speeds are from an Apple silicon Mac with Node 22.15 and Bun 1.5. Two copies of the same code usually differed by up to 10%, and by more for the smallest documents. Smaller effects only count if they came back with every document measured in a process of its own.

## Kept in `diff`

- **Compare the first member before the whole element** (`startsEqual`). Different rows usually differ there. Without it, 8 edited rows took 1.5x as long on Node and 1.3x on Bun.
- **Don't look for shifted elements in up to 8 changed elements if both sides are equally long** (`findShift`). Five changed numbers would take 1.4x as long on Node and 1.3x on Bun. This is a trade: looking anyway made the patches of random lists 0.6% shorter.
- **Two rows that start the same are the same row, edited.** `findShift` then stops looking. Xignite and Twitter documents would take 1.2x as long.
- **If the next elements are equal, this one was replaced.** `findShift` then stops looking as well. 300 nested rows with every fifth edited would take 1.2x as long.
- **Prefer an addition when the new array has more left, otherwise a removal** (`findShift`). Always preferring the addition made the patches of random lists 1% longer.
- **Skip a run of equal elements after a change** (`matchRuns`). It is unclear which of them is the new one. Without this, `[a, b]` to `[d, a, b, b]` adds `b` in full instead of copying it.
- **Only hash the new elements that have no match yet, and all of them only if some are still left** (`skipMatched`). Swapping 2 rows would take 2 to 2.4x as long. It is off when elements were added, because those can be copies of a matched one.
- **Don't compare two rows with the same value in the first quarter of the changes** (`isLate`). A key that repeats that early is probably the same in many rows, such as a type, and proves nothing. 300 edited rows with 100 such keys would take 5-10% longer.
- **Cut the default hash of text and numbers to a signed 32-bit number** (`cachedHash`). `ValueMap` has a faster path for those. 1,000 reordered numbers would take 1.2x as long on Bun. A custom hash stays as it is, see [0003](0003-match-by-hash-then-verify.md).
- **Check the types of two members before building their path** (`generateUnchangedMembers`). An object with 1,000 changed numbers and a new key would take 1.2x as long on Node.
- **Only shorten the patch when a removal became a move.** Setting `length` costs 0.02 µs on Node even if it stays the same, 10% of a diff that removes one key.
- **Don't hash an added value when nothing is unchanged.** Adding 1,000 rows to an object would take 1.8x as long.

## Kept in `apply`

- **Compare the depth of both pointers of a move first**, with `preserveKeyOrder`. A key can only be renamed within one object, so pointers of different depth need no second lookup. Without it, moves into a deeper object took 1.2x as long.
- **Only search a copied value for unfinished arrays and objects when there are any** (`settle`). Copying 300 rows 40 times would take 1.8x as long on Node and 2.2x on Bun.
- **No state for runs in patches of up to 32 operations.** Creating it made patches of 2 operations up to 1.35x slower on Node and 1.2x on Bun.

One check looks like a shortcut but isn't: `findMovingElements` returns early when everything is in order. Without that it never ends if no element has a match.

## Removed

None of these changed a patch, except for arrays that are too deep to diff.

- Arrays that start with an object were cloned in their own loop. Without it, lists of 10 or more rows are cloned 21-24% faster on Bun and as fast on Node, and the Xignite, Stackoverflow and Twitter documents take the same time. Arrays with a single object take 10-18% longer in some cases.
- The neighbours of matched elements were only matched if something was repeated. If nothing is, there is nothing left to match, and checking that is as cheap.
- When an array was too deep to diff, the operations found so far were taken out of the patch. They are valid, and objects always kept them.
- Checks that repeated another one: for `undefined` in `deepEquals`, for an unknown operation after the patch was checked, and for objects that were rebuilt.

## Consequences

- A new threshold or shortcut needs its reason and its measurement in an ADR.
- Results depend on the engine. The separate loop for cloning was measured as faster when it was added, and no longer is. Measure again after a major version of Node or Bun.

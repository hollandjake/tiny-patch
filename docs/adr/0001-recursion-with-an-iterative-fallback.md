# Recursion with an iterative fallback

`deepClone`, `deepEquals` and `hash` recurse, and switch to an explicit stack only for the subtree where the call stack overflows. Recursion was faster for every realistic input (20-45% for `hash`), but overflows on deep documents. Catching the `RangeError` at each level keeps the fast path and still handles any depth that fits in memory.

`diff` has no iterative version. A subtree that overflows is replaced as a whole, and its siblings still get a detailed diff. Unchanged values are gathered from wherever the first added key is, so in very deep documents fewer copies may be found. The patch is still correct.

## Consequences

- Any `RangeError` counts as an overflow, including one thrown by a getter in the input. Tests use this to reach the fallback at a fixed depth.
- The depth that overflows depends on the engine and on what is already on the stack. For nested objects, Bun 1.5 overflowed between 15,000 and 30,000 levels, and Node 22 between 2,000 and 5,000.
- `hashIterative` can continue a hash that `hashRecursive` started, so only `hash` converts the result to an unsigned number.
- `diff` hashes too deep values from the bottom up. Every value it hashes is remembered, so no call has to go deeper than one level.
- The fallbacks are written for size, because few documents reach them. For 50,000 rows inside 20,000 levels, comparing takes 10 ms instead of 5 on Node and 13 instead of 4 on Bun, and cloning up to 2.3x as long on Bun.

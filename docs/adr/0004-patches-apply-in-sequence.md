# Patches apply in sequence

Each operation in a patch sees the document as the previous ones left it, so `diff` only refers to a position once it is settled.

- An array records its unchanged elements after it has been diffed, because other elements can't copy from a position that is still moving.
- Turning a `remove` into a `move` delays the removal, so it is only done when no operation in between touches that value or shifts it.
- `move` looks up its target after removing the source, because the removal can shift the indices in the target path.
- Filling an empty array is a `replace`. An `add` would insert a new element when the parent is an array too.
- When only one side is an array, the value is replaced as a whole.

## Why array patches are right and short

Elements are matched first. With the default hash, runs of elements that line up (ADR 0002) are matched before anything else. A single one between two changes doesn't count: common values such as `null` line up by accident, which made patches 6% longer for random lists with many repeats. Of the others, one that appears once on both sides is matched with itself. After that, the neighbours of matched elements are matched if they are equal, and the start and end of the array count as matched. What is left goes in order: the first old element with a hash to the first new one with it, and so on.

`transformArray` then fills the new array from the start. Before index `i`, everything is final. The old elements that are still waiting come after it. At each index it does one of these:

- **The new element has no match:** if the first waiting element isn't needed, it is replaced or edited in place. Otherwise the new one is added, or copied from an equal element before `i`, which is final.
- **The new element has a match:** unneeded elements in front of it are removed first, unless it has to move anyway: they may still be replaced later. If it is then the first waiting element, it is already in place. If not, something has to move.

Only elements outside the longest run that is already in the right order ever move, which is the smallest possible number for this matching. When elements repeat, another matching can sometimes do better: up to 18% of the reorderings of 6 elements with repeats took more moves than necessary. The others are fixed and keep their order. When a moving element is in front of the wanted one, it moves back to just after the fixed element that comes before it in the new array, so it is in place when its turn comes. When the wanted element is a moving one itself, it moves forward to `i`. Either way each element moves at most once.

This departs from the JDR algorithm in two ways. JDR always matches repeated elements in order, so removing the first of 1,000 rows with a divider after every fourth one shifted every divider and took 200 operations. And it applies every operation in order of index, always moving the wanted element forward. Moving one element back over `n` others takes `n` operations that way, and removing `k` scattered elements takes up to `k²/2`.

A waiting element sits at `i` plus the number of waiting elements before it. A Fenwick tree counts those, but only when something moves. Without moves, the wanted element is always the first one waiting.

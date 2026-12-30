# Conformance is tested, not proven

Three tests check that `apply` follows RFC 6902 and that the patches of `diff` create the new document:

- **`json-patch-tests`**, the community's conformance suite, runs as normal and as minified patches, with and without `preserveKeyOrder`.
- **Every pair of small documents** goes through `diff`, and both `apply` and `rfc6902` have to turn the patch into the second document. These are lists of up to 5 items, lists of up to 3 objects, small objects and nested documents: 2.5 million pairs in about 7 seconds. Some use a `hash` that returns the same number for every value.
- **The fuzzer** covers larger documents, see [0011](0011-a-monthly-fuzzer-reports-issues.md).

A formal proof was tried and dropped. LemmaScript and Dafny proved that escaping a key can be undone, but LemmaScript does not model changing nested objects in place, which is how `apply` works. A proof in Lean would be about a copy of the code, so it would need the same tests to connect the two.

## Consequences

- The suite is pinned to a commit on GitHub, because the version on npm has 78 cases instead of 95.
- The small documents don't reach the code for long lists or large patches. The other tests and the fuzzer do.
- They caught 7 of 11 mistakes made in `diff` on purpose. The other 4 gave no wrong patch in the fuzzer either, but one made patches larger, which only the other tests check.

# Benchmarks run on Node

Tests, linting and formatting use Bun, but the benchmarks run on Node. CodSpeed controls V8 through flags to get repeatable results, and has no documented support for Bun. They use `tinybench`, which CodSpeed supports without Vitest.

## Consequences

- Node runs the TypeScript source directly, so `src` can only use syntax that Node can strip. `bench.hooks.mjs` adds the file extensions that Node requires in imports.
- CodSpeed's `tinybench` plugin starts measuring before it calls its own wrapper function, so the first benchmark in each file would also pay for compiling it. `bench.hooks.mjs` calls the wrapper once beforehand.
- CodSpeed identifies a benchmark by its file path, group and name. Renaming any of them starts a new history.
- The comparison in `dataset` replaces the hash of `json-diff-rfc6902`, which matches by fields such as `id` even when that is not asked for. All libraries are then compared on content alone.

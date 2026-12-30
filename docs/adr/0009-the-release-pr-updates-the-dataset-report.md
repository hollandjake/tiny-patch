# The release PR updates the dataset report

The report in `dataset` went stale, because someone had to remember to run it. The release workflow now runs it each time Release Please creates or updates the release PR, and adds the result to that PR's commit. `main` only accepts changes through a PR, so the report can't be pushed there after a release.

## Consequences

- The checkout needs the parent commit too (`fetch-depth: 2`). Amending the only commit of a shallow clone creates one without a parent, which cuts the branch off from `main`.
- Release Please rebuilds its branch when the release notes change, which drops the report. The same workflow run then adds it again. Commits that don't change the release notes, such as `chore`, leave the report as it is.
- Durations come from a shared GitHub runner. Compare the libraries within one report, not durations between reports. The hardware is listed at the end of the report.
- The report never blocks a release. If it fails, the release PR has the previous one.
- Every library is measured on Node and on Bun, each in its own process, because the two differ by up to 2x and most users run Node. Patch sizes do not depend on the runtime, so they are listed once.
- To be fair to every library, each one runs through all documents a few times before anything is measured, and they take turns to go first. Without that, two copies of the same code differed by up to 13% on Node. Now it is up to 4%, and 11% on Bun.
- Some cloud machines don't report a CPU speed. The report then leaves it out.
- The time to apply a patch is measured with the same patches, from tiny-patch, for every library. Otherwise a library would look slow because of the patches it creates. Each run gets a freshly parsed document and patch, because some libraries change both. A wrong result fails the report.
- The report also runs the benchmarks of Fast-JSON-Patch (`dataset/fastJsonPatchSuite.ts`) and draws them as charts, which the README shows. They cover tiny patches, where fixed costs decide, while the dataset covers real documents. Every run gets a fresh document, because `remove` and `move` would otherwise fail from the second run on.

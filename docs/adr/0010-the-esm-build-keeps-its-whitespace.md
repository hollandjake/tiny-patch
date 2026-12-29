# The ESM build keeps its whitespace

The minifier removes `/* @__PURE__ */` marks along with the whitespace. Without that mark on the object behind the default export, bundlers can't drop it, and it refers to every function. An app that imported only `deepClone` then shipped the whole library: 6.7 kB gzipped instead of 0.6 kB.

So the ESM build is compressed and its names are shortened, but it is not stripped of whitespace. Bundlers do that themselves. The CommonJS and UMD builds are still fully minified.

In those two builds the default export is the exports object itself, instead of a second object that lists every function again (0.2 kB gzipped). The ESM build can't do that, because a module has no exports object.

Repeated code costs almost nothing after gzip. Shorter tables for `minify` and `maximize`, and dropping the optional arguments in `apply`, made the code 2-14% shorter but not smaller once compressed. Shortening property names would save 2%, and needs another build tool. What helps is removing logic that exists only once. Measure small diffs after such a change: using `concat` for three short lists made a diff with one added key take 0.27 µs instead of 0.14.

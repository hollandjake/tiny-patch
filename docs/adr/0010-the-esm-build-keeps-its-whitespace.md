# The ESM build keeps its whitespace

The minifier removes `/* @__PURE__ */` marks along with the whitespace. Without that mark on the object behind the default export, bundlers can't drop it, and it refers to every function. An app that imported only `deepClone` then shipped the whole library: 6.7 kB gzipped instead of 0.6 kB.

So the ESM build is compressed and its names are shortened, but it is not stripped of whitespace. Bundlers do that themselves. The CommonJS and UMD builds are still fully minified.

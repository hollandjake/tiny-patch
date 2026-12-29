import { build } from "tsdown";

await build({
    entry: ["./index.ts"],
    outDir: "./dist",
    platform: "neutral",
    target: "es6",
    fixedExtension: true,
    format: {
        esm: { minify: { compress: true, mangle: true, codegen: false } },
        cjs: {
            outputOptions: {
                exports: "named",
            },
            plugins: [
                {
                    name: "cjs-interop",
                    renderChunk(code) {
                        const fallback = `
// Compatibility fallback for direct CJS require()
if (module.exports && module.exports.default) {
  Object.assign(module.exports, module.exports.default);
}
`;
                        return { code: code + fallback };
                    },
                },
            ],
        },
        umd: {
            outputOptions: {
                name: "tinypatch",
                exports: "named",
            },
        },
    },
    dts: true,
    clean: true,
    minify: true,
});

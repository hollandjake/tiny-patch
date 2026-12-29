import { build } from "tsdown";

const singleExportList = {
    name: "single-export-list",
    transform(code: string, id: string) {
        return id === `${import.meta.dirname}/index.ts` ? { code: 'export * from "./src";' } : undefined;
    },
};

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
                esModule: true,
                outro: "exports.default = exports;",
            },
            plugins: [singleExportList],
        },
        umd: {
            outputOptions: {
                name: "tinypatch",
                exports: "named",
                esModule: true,
                outro: "exports.default = exports;",
            },
            plugins: [singleExportList],
        },
    },
    dts: true,
    clean: true,
    minify: true,
});

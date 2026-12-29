import { registerHooks } from "node:module";

// Lets Node run the benchmarks from source: the imports in src have no file extension, which Node requires.
registerHooks({
    resolve(specifier, context, nextResolve) {
        const isExtensionless = /^\.\.?\/(?:.*\/)?[^./]+$/.test(specifier);
        return nextResolve(isExtensionless ? `${specifier}.ts` : specifier, context);
    },
});

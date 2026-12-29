import { registerHooks } from "node:module";

registerHooks({
    resolve(specifier, context, nextResolve) {
        const isExtensionless = /^\.\.?\/(?:.*\/)?[^./]+$/.test(specifier);
        return nextResolve(isExtensionless ? `${specifier}.ts` : specifier, context);
    },
});

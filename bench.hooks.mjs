import { registerHooks } from "node:module";
import { wrapWithRootFrame } from "@codspeed/core";

registerHooks({
    resolve(specifier, context, nextResolve) {
        const isExtensionless = /^\.\.?\/(?:.*\/)?[^./]+$/.test(specifier);
        return nextResolve(isExtensionless ? `${specifier}.ts` : specifier, context);
    },
});

const compileCodSpeedWrapper = wrapWithRootFrame(() => {});
await compileCodSpeedWrapper();

const DIRECTIVE = /^\/?\s*(@ts-expect-error\b|<reference\s)/;

const noComments = {
    meta: {
        type: "suggestion",
        messages: {
            comment: "Say it in the code instead, or record the decision in docs/adr.",
        },
        schema: [],
    },
    create(context) {
        const { sourceCode } = context;
        return {
            Program() {
                for (const comment of sourceCode.getAllComments()) {
                    if (!DIRECTIVE.test(comment.value)) context.report({ loc: comment.loc, messageId: "comment" });
                }
            },
        };
    },
};

export default {
    meta: { name: "local" },
    rules: { "no-comments": noComments },
};

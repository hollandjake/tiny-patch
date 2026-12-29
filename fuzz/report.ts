import { readdirSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";

const LABEL = "fuzzer";
const MAX_TEXT_LENGTH = 20_000;

const [area, folder, log] = process.argv.slice(2);
const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SHA } = process.env;
const run = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;

const block = (text: string) => `~~~~~~\n${text.slice(0, MAX_TEXT_LENGTH).toWellFormed()}\n~~~~~~`;

const findings: { title: string; body: string }[] = [];
for (const file of readdirSync(folder)) {
    const { name, replay, message, cause } = await Bun.file(join(folder, file)).json();
    findings.push({
        title: `Fuzzer: "${name}" fails`,
        body: `The monthly fuzzer found an input that breaks this rule: ${name}.\n\n${block(message)}\n\n${block(cause)}\n\nReplay it on ${GITHUB_SHA}:\n\n${block(replay)}\n\n[Workflow run](${run})`,
    });
}
const text = await Bun.file(log).text();
if (findings.length === 0 || !/^Ran \d+ tests? across/m.test(text)) {
    findings.push({
        title: `Fuzzer: the ${area} tests crashed or ran out of time`,
        body: `The run stopped before it could report an input. An endless loop or running out of memory can cause this. Run \`FUZZ_SECONDS=600 bun test ./fuzz/${area}.fuzz.ts\` on ${GITHUB_SHA} with \`${/^FUZZ_SEED=.*$/m.exec(text)?.[0]}\` to repeat it.\n\n${block(text.slice(-MAX_TEXT_LENGTH))}\n\n[Workflow run](${run})`,
    });
}

await $`gh label create ${LABEL} --description "Found by the monthly fuzzer" --color d73a4a --force`;
const open: { number: number; title: string }[] =
    await $`gh issue list --label ${LABEL} --state open --limit 1000 --json number,title`.json();

for (const { title, body } of findings) {
    const existing = open.find((issue) => issue.title === title);
    const input = new Response(body);
    if (existing === undefined) await $`gh issue create --title ${title} --label ${LABEL} --body-file - < ${input}`;
    else await $`gh issue comment ${existing.number} --body-file - < ${input}`;
}

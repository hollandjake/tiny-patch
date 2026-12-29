# A monthly fuzzer reports issues

Most bugs so far came from combinations nobody thought to test, such as a key called `-` or array elements that share a hash. On the first of each month, the `fuzz` workflow tries random documents and patches for 10 minutes per test, and creates an issue for each test that fails.

The parts are existing tools. `fast-check` creates the inputs and shrinks a failing one to a minimal example. `rfc6902` is the reference for what a patch should do. Only the rules in `fuzz` are our own. Jazzer.js was the main alternative: it is guided by code coverage, but it creates bytes instead of JSON and needs Node. ClusterFuzzLite doesn't support JavaScript, and OSS-Fuzz only accepts projects with many users.

## Consequences

- The fuzz tests are not part of `bun test`, so a pull request never fails because of an unrelated bug. Run them with `bun run fuzz`. `FUZZ_SECONDS` sets the time per test.
- An issue contains a command that replays the input. It only works on the commit it names, because changing a generator changes what a seed creates.
- A test stops at its first failure, so a known bug can hide others behind the same test until it is fixed. While its issue is open, new failures are added to it as comments.
- `apply` is less strict than `rfc6902` on purpose: it can replace or remove the whole document, and `-` can refer to the last element. The test for rejected operations leaves out `-`, and operations on the whole document are only tested through `diff`.
- The performance test only catches extreme cases, because it runs on shared hardware: 20,000 members have to take less than 3 seconds. The benchmarks catch smaller changes.
- Issues are public, also when the input could be used to attack an application.
- GitHub turns off scheduled workflows after 60 days without activity in a public repository.

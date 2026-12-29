# No code comments

Comments went stale without anyone noticing, and some excused problems that needed fixing. The code says what it does, `docs/adr` says why, and issues track what is wrong. The lint rule `local/no-comments` rejects every comment except `@ts-expect-error` and `/// <reference>`.

## Consequences

- `eslint-suppressions.json` holds the number of existing violations per file. More of them fails the check, and so does fewer, until `bun lint --no-inline-config --prune-suppressions` lowers the number.
- The check ignores `eslint-disable` comments, so they can't be used to get around a rule.
- Doc comments on the public API stay for now, because they ship in the published types.

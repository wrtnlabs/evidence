# Running and checking

## Type checking

Use `pnpm build` for type and lint checks. Inspect package metadata and preparation scripts directly.

## Local runs

Prove a change first with the narrowest test that fails without it. Run affected tests with `pnpm start --include <filter>`. Leave full suites to CI.

Record cases, behaviors and results in the pull request or commit message. Never put verification checklists or proof notes in code, tests or documentation. Claim preservation only for tested cases.

## CI

Rely on CI only for the candidate revision with every applicable job passing. Report a check that could not run with its command and the limitation.

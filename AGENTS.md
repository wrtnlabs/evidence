# AGENTS.md

`evidence` is a standalone Evidence Graph checker in TypeScript on upstream Tree-sitter WASM. The pnpm workspace holds the published package in `packages/evidence` and its logic unit tests in `test`.

## Principles

Work from evidence and fix by cause.

- When evidence leaves the answer unclear or sources conflict, decide by the field's standard practice. Ask the user only about a conflict with a user order.
- Follow the [workflow](.agents/skills/development/workflow.md). Finish each [round](.agents/skills/development/workflow.md#rounds) before fixing its findings by cause.
- Run tests under the [local run rules](.agents/skills/development/testing/running.md#local-runs) and check types under [type checking](.agents/skills/development/testing/running.md#type-checking).

Use official `web-tree-sitter` and pinned upstream grammars through the [adapter contract](.agents/skills/evidence-graph/SKILL.md). Never fork the engine or import a language compiler to cover missing syntax without a product decision. Record a grammar defect with its owner.

Keep deliverables and the checkout clean.

- Write code, comments, documents, commits, issues and pull requests in English.
- Ship one pull request per topic.
- Delete every scratch file once it has served.

Carry the work to completion under the [workflow](.agents/skills/development/workflow.md#no-waiting).

- Give the user progress updates with the next tool call.
- Get the user's authorization for destructive or outward-facing actions.

## Attitude

Work with the user.

- Follow the request. Widen it only when the user delegates that choice.
- Give the user's instructions precedence over skills.
- Answer the user's questions before resuming work.
- Write to the user in their language.
- Work alone unless the user explicitly orders subagents.

Stay honest.

- Name the commit and check run behind each completion claim.
- Report an unverified result as unverified.
- Never deviate from a user order or skill on your own judgment. Change a [prescribed method](.agents/skills/development/workflow.md#prescribed-methods) only after a completed round disproves it, and report the contrary result.
- Write the true time in records; never edit one to hide a failure.

## Skills

Follow only the links that match the task, before starting work and again when the scope changes.

| Skill | Use when |
| --- | --- |
| [contracts](.agents/skills/contracts/SKILL.md) | Write or review maintained declarations, tests or their evidence checklists |
| [development](.agents/skills/development/SKILL.md) | Change code, JSDoc, tests or workflows |
| [evidence-graph](.agents/skills/evidence-graph/SKILL.md) | Change graph semantics, configuration types, adapters, grammars or diagnostics |
| [issue-campaign](.agents/skills/issue-campaign/SKILL.md) | Run a broad audit or repeated issue-to-PR rounds |
| [multi-agent](.agents/skills/multi-agent/SKILL.md) | Start, brief or audit authorized subagents, or work as one |
| [optimization](.agents/skills/optimization/SKILL.md) | Choose a traversal, reuse results or reduce processing costs |
| [prompting](.agents/skills/prompting/SKILL.md) | Write a document, comment, issue or PR, or change `AGENTS.md` or a skill |
| [pull-request](.agents/skills/pull-request/SKILL.md) | Commit or push work, or open, update or merge an authorized PR |
| [review](.agents/skills/review/SKILL.md) | Review or self-review |

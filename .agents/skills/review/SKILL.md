---
name: review
description: Reviews Evidence changes, including self-reviews.
---

# Review

## Review rules

Each round, read the entire declared scope in the current checkout, including completed features. Trace consumers, tests and generated output. For document- or skill-only changes, review only the diff.

- Trace [demand](../optimization/work.md#demand) and [judge each optimization](../optimization/measurement.md#judge-the-change).
- Check public entry points, package contents, determinism and failure paths under [conventions](../development/convention.md) and [implementation](../development/implementation.md).
- Verify each [checklist answer](../contracts/SKILL.md) against its declaration. Apply the [graph questions](../evidence-graph/SKILL.md#review-questions) to graph, adapter and diagnostic changes.
- For a finding based on the [writing rules](../prompting/documentation.md), name the misreading it causes. Discard unsupported preferences.

Include pre-existing defects in scope. Report those outside it. Fix findings under the [workflow](../development/workflow.md#rounds) until a round finds none. Give reviewers the decisions settled in prior rounds.

## Overall self-review

Review the base-to-head diff and uncommitted work. Report the final round's open findings, every check that could not run and every claim not yet proven on a real host.

## Individual self-review

Review one pushed commit's diff as the declared scope.

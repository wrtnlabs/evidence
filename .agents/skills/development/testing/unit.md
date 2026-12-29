# Unit tests

## What to test

Test each package guarantee on the smallest input that exercises it, even across package calls. Reproduce defects at the responsible operation.

## Regression tests

For each guarantee a change adds, repairs or risks, keep a test that proves it now and catches a specific future failure. Reuse existing cases that do both. Assert all relevant results, boundaries, ordered findings, state transitions and side effects that expose the failure to the caller. Leave implementation choices open.

For example, if rejection must preserve a value, the error alone cannot prove it. Store a value, submit an invalid replacement, check the finding and read back the original. For a [repair](../repair.md#verification), confirm the test catches the original defect.

## Cases

Cover distinct decisions, boundaries and interactions. Omit redundant combinations of independent inputs when one case can check each guarantee separately.

- For a [ported algorithm](../foreign-source.md), cover the upstream test cases that its contract admits.
- At the owning operation, check domain conditions, its own overflow and the findings for each violation.
- For static errors, combine independent faults with a check that one of them blocks. Assert the full ordered findings.

## Expectations

Every test is a logic unit test in the `test` workspace that calls maintained source directly. The [test contracts](../../contracts/testing.md) define the evidence every test must provide.

## Work-count guards

Test each optimization through the consumer. Check the result, ordered findings and a deterministic upper bound on work derived from the input and requested result. Run the unoptimized path as a control and require it to exceed the bound. Allow cheaper algorithms.

Count reads, probes, evaluations, cache hits or allocated bytes at an existing boundary, such as a getter or typed reader. Never substitute a test implementation or judge cost by elapsed time. Never raise a timeout to pass.

On the first call, count method selection and each alternative's preparation separately. Count visits per input. Require zero work exclusive to skipped inputs and unselected methods, including on early returns. Vary the request, selection or context to require the skipped work and verify it runs, including for validation. For [reuse](../../optimization/reuse.md#test), count recomputations across requests and edits.

For growth guarantees or shape-dependent costs, check the bound at N and 2N. Compare shapes that affect cost, such as balanced and skewed trees or distinct and tied keys. Hold output size fixed where possible. Count extra visits, depth and temporary storage separately from the work of producing the output.

For pending work, stall or fail a consumer and complete requests out of order. Check peak live bytes and handles, buffer lifetime and publication order. Where one request can supersede another, do so with and without a remaining reader. Count stages started after cancellation and require no stale publication.

## Layout

A test is one exported `test_<behavior>` in `test/src/features/<category>/test_<behavior>.ts`. `test/src/index.ts` discovers it through `@nestia/e2e`'s `DynamicExecutor`, and it asserts with `TestValidator`. Keep one test workspace, `test`, never a second `tests` tree, and reuse `test/src/internal`.

## Fixtures and documentation

- Start each test with a JSDoc summary, a paragraph on its purpose, and numbered steps naming the initial state, action, and expected outcome, with sublists where one step checks several outcomes. Claim only what the assertions exercise.
- Create files and directories only under the gitignored `test/.tmp`, through `EvidenceTestFileSystem.experiment(location, records, closure)`, `save`, and `erase`. Write multiline source fixtures with `dedent` from `@typia/utils`.
- Obtain pinned grammars through `EvidenceTestParserAssets`, which keeps them in memory for the test process.
- Use English file and directory names. Unicode belongs in content and identifiers only when the test verifies it.
- Read a type's literal values through typia reflection instead of restating them.

import {
  EvidenceGoAdapter,
  EvidenceGraph,
  EvidenceMarkdownAdapter,
  EvidenceRubyAdapter,
  EvidenceRustAdapter,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceInventory,
  IEvidenceGraphResult,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Rejects evidence tags that a language adapter cannot attach to the selected
 * declaration.
 *
 * Comment-boundary handling is part of graph correctness: a tag must cover the
 * declaration that owns it, rather than a neighbouring declaration whose text
 * happens to be aligned with the annotation.
 *
 * 1. Analyze Ruby and Rust member declarations with correctly attached evidence
 *    tags, then require each selected member to cover the Markdown
 *    requirement.
 * 2. Replace each tag with ordinary text and require both results to fail:
 *
 *    - The requirement remains the missing unit.
 *    - Removing documentation cannot leave accidental coverage behind.
 * 3. Put a Go tag at the end of an earlier variable declaration and require that
 *    it cannot cover the later selected declaration.
 * 4. Move the Go tag to the selected declaration's leading comment and require
 *    coverage to recover.
 *
 * @evidence contracts/testing.md#behavioral-verification Analyzes Ruby, Rust and Go sources with attached, removed and misplaced tags and evaluates coverage of a Markdown requirement.
 * @evidence contracts/testing.md#independent-expectations Expectations follow each language's attachment rule, written from the adapters' documented contracts rather than their output.
 * @evidence contracts/testing.md#distinguishing-cases Covers correct attachment, tags replaced by plain text, a Go tag at the end of an earlier declaration, and recovery when it moves to the leading comment.
 * @evidence contracts/testing.md#execution-ownership The exported test_graph_adapter_comment_boundaries is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_graph_adapter_comment_boundaries(): Promise<void> {
  const reference = await new EvidenceMarkdownAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "docs/spec.md",
      "## Value {#value}\n\nRequires a value.\n",
    ),
  );
  const tag: string =
    "@evidence docs/spec.md#value Implements the value. (satisfied: true)";
  const cases = [
    {
      adapter: new EvidenceRubyAdapter(),
      file: "src/value.rb",
      content: dedent`
      class Value
      =begin
      ${tag}
      =end
        attr_reader :value
      end
    `,
    },
    {
      adapter: new EvidenceRustAdapter(),
      file: "src/value.rs",
      content: dedent`
      pub struct Value(
        /// ${tag}
        // Ordinary comments must not move the field or its documentation.
        pub i32,
      );
    `,
    },
  ];
  for (const scenario of cases) {
    const claim = await scenario.adapter.analyze(
      EvidenceTestSourceSnapshot.create(scenario.file, scenario.content),
    );
    const removed = await scenario.adapter.analyze(
      EvidenceTestSourceSnapshot.create(
        scenario.file,
        scenario.content.replace(
          tag,
          "This declaration has no acknowledgement.",
        ),
      ),
    );

    TestValidator.equals(
      "attached member documentation covers the target",
      (await evaluate(claim, reference)).success,
      true,
    );
    const missing = await evaluate(removed, reference);
    TestValidator.equals(
      "removing the annotation fails coverage",
      missing.success,
      false,
    );
    TestValidator.equals(
      "the selected requirement remains missing",
      EvidenceTestGraph.obligation(missing, 0, 0).missingUnitIds,
      reference.units
        .filter((unit) => unit.symbol === "h2")
        .map((unit) => unit.id),
    );
  }

  // Aligned Go trailing comments previously supplied false coverage from the next declaration.
  const go = new EvidenceGoAdapter();
  const invalid = await go.analyze(
    EvidenceTestSourceSnapshot.create(
      "src/value.go",
      `package value\nvar Before = 1 // ${tag}\n               var Value = 2\n`,
    ),
  );
  const fixed = await go.analyze(
    EvidenceTestSourceSnapshot.create(
      "src/value.go",
      `package value\nvar Before = 1\n               // ${tag}\n               var Value = 2\n`,
    ),
  );
  TestValidator.equals(
    "trailing tags cannot satisfy coverage",
    (await evaluate(invalid, reference)).success,
    false,
  );
  TestValidator.equals(
    "moving the tag to a real host restores coverage",
    (await evaluate(fixed, reference)).success,
    true,
  );
}

/**
 * Evaluates the selected public property against the independent Markdown
 * requirement.
 *
 * The helper excludes the control declaration named `Before` and uses the
 * Markdown heading as the sole required reference, keeping each boundary case
 * focused on whether its comment attaches to the intended property host.
 */
async function evaluate(
  claim: IEvidenceInventory,
  reference: IEvidenceInventory,
): Promise<IEvidenceGraphResult> {
  const selected = reference.units
    .filter((unit) => unit.symbol === "h2")
    .map((unit) => unit.id);
  return EvidenceGraph.evaluate({
    claims: [
      {
        severity: "error",
        inventory: claim,
        unitIds: claim.units
          .filter(
            (unit) => unit.symbol === "property" && unit.name !== "Before",
          )
          .map((unit) => unit.id),
        references: [
          {
            severity: "error",
            inventory: reference,
            unitIds: selected,
            singleEvidencePerSymbol: true,
            resolutions: await EvidenceTestGraph.resolveDeclarations(
              claim,
              reference,
              selected,
            ),
          },
        ],
      },
    ],
  });
}

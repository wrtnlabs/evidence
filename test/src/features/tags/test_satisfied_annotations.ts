import { EvidenceMarkdownAdapter } from "@wrtnlabs/evidence";
import type {
  IEvidenceDeclaration,
  IEvidenceDiagnostic,
  IEvidenceInventory,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Separates satisfaction metadata from the reason in both tag forms.
 *
 * An author must explain the answer even when the status is explicit.
 *
 * 1. Read a CRLF document with inline and nested heading answers.
 * 2. Require each reason without its marker and ignore a fenced example.
 * 3. Reject otherwise empty answers in both forms.
 * 4. Vary status spelling, placement and examples while preserving the reason.
 *
 * @evidence contracts/testing.md#behavioral-verification The Markdown adapter must preserve explanations without status suffixes and reject status-only answers.
 * @evidence contracts/testing.md#independent-expectations Two written sentences supply reasons and two further tags have no explanation. Only the final exact marker outside examples supplies a boolean.
 * @evidence contracts/testing.md#distinguishing-cases Checks both values, CRLF, empty prose, nested headings, a review, malformed and conflicting markers and examples in both forms. The checker test owns reference policy.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor discovers this function and it calls the Markdown adapter directly on an in-memory snapshot.
 */
export async function test_satisfied_annotations(): Promise<void> {
  const content: string = dedent`
    # Checkout
    <!-- @evidence docs/rules.md#refund Refunds the fee. (satisfied: true) -->
    <!-- @evidence docs/rules.md#empty (satisfied: false) -->

    ## @evidence docs/rules.md#partial
    <!-- @evidenceReview docs/rules.md#partial #1234567 Checked the calculation. -->

    Partial refunds omit the fee.

    ~~~md
    - satisfied: true
    ~~~

    - satisfied: false

    #### @evidence docs/rules.md#empty

    - satisfied: true
  `.replaceAll("\n", "\r\n");
  const inventory: IEvidenceInventory = await new EvidenceMarkdownAdapter().analyze(
    EvidenceTestSourceSnapshot.create("checkout.md", content),
  );
  TestValidator.equals(
    "status is separate from prose",
    inventory.declarations.map((entry: IEvidenceDeclaration): string => entry.reason),
    ["Refunds the fee.", "Partial refunds omit the fee."],
  );
  TestValidator.equals(
    "both empty explanations fail",
    inventory.diagnostics.map((entry: IEvidenceDiagnostic): string => entry.code),
    ["missing-evidence-reason", "missing-evidence-reason"],
  );
  TestValidator.equals("review survives", inventory.reviews[0]?.description, "Checked the calculation.");
  TestValidator.equals(
    "recorded statuses",
    inventory.declarations.map((entry: IEvidenceDeclaration): boolean | null | undefined => entry.satisfied),
    [true, false],
  );

  const invalid: readonly string[] = [
    "- satisfied: True",
    "- Satisfied: true",
    "- satisfied: yes",
    "- satisfied:",
    "satisfied: true",
    "* satisfied: true",
    "- **satisfied**: true",
    "- satisfied: true ",
    "- satisfied: false, no test yet",
    "- satisfied: true\n\nMore prose.",
    "- satisfied: true\n\n~~~\ncode\n~~~",
    "- satisfied: true\n- satisfied: true",
    "- satisfied: false\n- satisfied: true",
    "- **satisfied**: false\n- satisfied: true",
    "(satisfied: true)",
  ];
  const adapter: EvidenceMarkdownAdapter = new EvidenceMarkdownAdapter();
  for (const marker of invalid) {
    const section: IEvidenceInventory = await adapter.analyze(
      EvidenceTestSourceSnapshot.create("guide.md", `### @evidence rules.md\nReason.\n\n${marker}\n`),
    );
    TestValidator.equals(marker, section.declarations[0]?.satisfied, null);
  }
  const inline: readonly string[] = [
    "(satisfied: TRUE)",
    "(satisfied: false) (satisfied: true)",
    "(satisfied: true) More prose.",
    "(satisfied: yes)",
    "(satisfied: true",
    "(satisfied=true)",
    "(satisfied: false)(satisfied: true)",
  ];
  for (const marker of inline) {
    const comment: IEvidenceInventory = await adapter.analyze(
      EvidenceTestSourceSnapshot.create("guide.md", `<!-- @evidence rules.md Reason. ${marker} -->`),
    );
    TestValidator.equals(marker, comment.declarations[0]?.satisfied, null);
  }
  const examples: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create("guide.md", dedent`
      <!-- @evidence rules.md Prints \`example (satisfied: false)\`. (satisfied: true) -->
      ### @evidence rules.md#first
      Example only.
      ~~~md
      - satisfied: true
      ~~~
      #### @evidence rules.md#second
      Unverified.
      - satisfied: false
    `),
  );
  TestValidator.equals(
    "markers in examples stay inert",
    examples.declarations.map((entry: IEvidenceDeclaration): boolean | null | undefined => entry.satisfied),
    [true, undefined, false],
  );
}

import { EvidenceMarkdownAdapter, EvidenceTagParser } from "@wrtnlabs/evidence";
import type {
  IEvidenceDeclaration,
  IEvidenceDiagnostic,
  IEvidenceInventory,
  IEvidenceTagParseResult,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestDocumentation } from "../../internal/EvidenceTestDocumentation";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";
import type { IEvidenceTestDocumentation } from "../../internal/IEvidenceTestDocumentation";

/**
 * Separates satisfaction metadata from the reason in both tag forms.
 *
 * An author must explain the answer even when the status is explicit.
 *
 * 1. Read a CRLF document with inline and nested heading answers.
 * 2. Require each reason without its marker and ignore a fenced example.
 * 3. Reject otherwise empty answers in both forms.
 * 4. Vary status spelling, placement and examples while preserving the reason.
 * 5. Parse a multiline comment with a link, an exclusion and a review. Check that
 *    only positive answers consume markers.
 *
 * @evidence contracts/testing.md#behavioral-verification The Markdown adapter must preserve explanations without status suffixes and reject status-only answers.
 * @evidence contracts/testing.md#independent-expectations Two written sentences supply reasons and two further tags have no explanation. Only the final exact marker outside examples supplies a boolean.
 * @evidence contracts/testing.md#distinguishing-cases Checks both values, CRLF, empty prose, nested headings, a review, malformed and conflicting markers and examples in both forms. The checker test owns reference policy.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor discovers this function and it calls the Markdown adapter and tag parser directly on in-memory fixtures.
 */
export async function test_satisfied_annotations(): Promise<void> {
  const content: string = dedent`
    # Checkout
    <!-- @evidence docs/rules.md#refund Refunds the fee. (satisfied: true) -->
    <!-- @evidence docs/rules.md#empty (satisfied: false) -->

    ## @evidence docs/rules.md#partial
    <!-- @evidenceReview docs/rules.md#partial #1234567 Checked the calculation. -->

    \`refund()\` omits the fee.

    ~~~md
    - satisfied: true
    ~~~

    - satisfied: false

    #### @evidence docs/rules.md#empty

    \`example only\`

    - satisfied: true
  `.replaceAll("\n", "\r\n");
  const inventory: IEvidenceInventory =
    await new EvidenceMarkdownAdapter().analyze(
      EvidenceTestSourceSnapshot.create("checkout.md", content),
    );
  TestValidator.equals(
    "status is separate from prose",
    inventory.declarations.map(
      (entry: IEvidenceDeclaration): string => entry.reason,
    ),
    ["Refunds the fee.", "`refund()` omits the fee."],
  );
  TestValidator.equals(
    "both empty explanations fail",
    inventory.diagnostics.map(
      (entry: IEvidenceDiagnostic): string => entry.code,
    ),
    ["missing-evidence-reason", "missing-evidence-reason"],
  );
  TestValidator.equals(
    "review survives",
    inventory.reviews[0]?.description,
    "Checked the calculation.",
  );
  TestValidator.equals(
    "recorded statuses",
    inventory.declarations.map(
      (entry: IEvidenceDeclaration): boolean | null | undefined =>
        entry.satisfied,
    ),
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
    "- satisfied: true\n\n`value` remains unverified.",
    "(satisfied: true)",
  ];
  const adapter: EvidenceMarkdownAdapter = new EvidenceMarkdownAdapter();
  for (const marker of invalid) {
    const section: IEvidenceInventory = await adapter.analyze(
      EvidenceTestSourceSnapshot.create(
        "guide.md",
        `### @evidence rules.md\nReason.\n\n${marker}\n`,
      ),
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
      EvidenceTestSourceSnapshot.create(
        "guide.md",
        `<!-- @evidence rules.md Reason. ${marker} -->`,
      ),
    );
    TestValidator.equals(marker, comment.declarations[0]?.satisfied, null);
  }
  const examples: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "guide.md",
      dedent`
      <!-- @evidence rules.md Prints \`example (satisfied: false)\`. (satisfied: true) -->
      ### @evidence rules.md#first
      Example only.
      ~~~md
      - satisfied: true
      ~~~
      #### @evidence rules.md#second
      \`value\` remains unverified.
      - satisfied: false
    `,
    ),
  );
  // Inventory IDs sort lexically. Match the answers by target even when a
  // later heading has a longer decimal offset and sorts first.
  const answers: Map<string, IEvidenceDeclaration> = new Map(
    examples.declarations.map(
      (entry: IEvidenceDeclaration): [string, IEvidenceDeclaration] => [
        entry.target,
        entry,
      ],
    ),
  );
  TestValidator.equals("all three answers", answers.size, 3);
  TestValidator.equals(
    "inline example stays inert",
    answers.get("rules.md")?.satisfied,
    true,
  );
  TestValidator.equals(
    "fenced example leaves the explanation",
    answers.get("rules.md#first")?.reason,
    "Example only.",
  );
  TestValidator.equals(
    "fenced marker supplies no status",
    answers.get("rules.md#first")?.satisfied,
    undefined,
  );
  TestValidator.equals(
    "nested status",
    answers.get("rules.md#second")?.satisfied,
    false,
  );
  TestValidator.equals(
    "leading identifier keeps its prose",
    answers.get("rules.md#second")?.reason,
    "`value` remains unverified.",
  );

  const fixture: IEvidenceTestDocumentation =
    EvidenceTestDocumentation.create(dedent`
    /**
     * @evidence rules.md#tax Rounding is unverified
     * for negative amounts. (satisfied: false)
     * @link ../bill.ts#charge Adds the amount. (satisfied: true)
     * @evidenceExclude rules.md#fee External policy. (satisfied: false)
     * @evidenceReview rules.md#tax #abcdef0 Checked totals. (satisfied: true)
     * ## @evidence rules.md#receipt
     * Prints the fee.
     * - satisfied: true
     */
  `);
  const parsed: IEvidenceTagParseResult = EvidenceTagParser.parse(
    fixture.content,
    fixture.host,
    fixture.documentation,
  );
  TestValidator.equals("comment diagnostics", parsed.diagnostics, []);
  TestValidator.equals(
    "comment statuses",
    parsed.declarations.map(
      (entry: IEvidenceDeclaration): boolean | null | undefined =>
        entry.satisfied,
    ),
    [false, true, undefined, true],
  );
  TestValidator.equals(
    "comment explanations",
    parsed.declarations.map(
      (entry: IEvidenceDeclaration): string => entry.reason,
    ),
    [
      "Rounding is unverified\nfor negative amounts.",
      "Adds the amount.",
      "External policy. (satisfied: false)",
      "Prints the fee.",
    ],
  );
  TestValidator.equals(
    "review description remains intact",
    parsed.reviews[0]?.description,
    "Checked totals. (satisfied: true)",
  );
}

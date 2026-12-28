import {
  EvidenceFingerprint,
  EvidenceGraph,
  EvidenceMarkdownAdapter,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceDiagnostic,
  IEvidenceGraphClaim,
  IEvidenceGraphReference,
  IEvidenceGraphResult,
  IEvidenceInventory,
  IEvidenceUnit,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Keeps an unmet aggregate answer visible across reviews and other owners.
 *
 * Each declaration has its own status even when two hosts cite the same scope.
 *
 * 1. Cite a file with two selected children from two Markdown hosts. Give the
 *    false answer a current review and leave the true one unreviewed.
 * 2. Require one gap, one missing review and both children covered. Disable both
 *    policies and require no findings.
 * 3. Enforce uniqueness and require both duplicate owners to remain visible.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates real resolved comments and checks diagnostic counts and attribution, aggregate coverage and uniqueness when policies change.
 * @evidence contracts/testing.md#independent-expectations Two headings share one file citation per host. The reviewed host reports false and the second has no review, so the two findings must point to different comments.
 * @evidence contracts/testing.md#distinguishing-cases Exercises an unselected parent with two children, two distinct owners, a current review, a missing review and independent off switches. The checker test covers exclusions and checklists.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor discovers this exported test, which uses the Markdown adapter, resolver helper and graph evaluator in memory.
 */
export async function test_graph_satisfied(): Promise<void> {
  const adapter: EvidenceMarkdownAdapter = new EvidenceMarkdownAdapter();
  const rules: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create("rules.md", "## Tax\n## Fees\n"),
  );
  const file: IEvidenceUnit | undefined = rules.units.find(
    (unit: IEvidenceUnit): boolean => unit.symbol === "file",
  );
  if (file === undefined) throw new Error("Missing rules file.");
  const fingerprint: string = EvidenceFingerprint.inspect(
    rules,
    file.id,
  ).fingerprint;
  const hosts: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "guide.md",
      dedent`
      ## Legacy
      <!-- @evidence rules.md Still omits fees. (satisfied: false) -->
      <!-- @evidenceReview rules.md #${fingerprint} Confirmed the fee gap. -->
      ## Current
      <!-- @evidence rules.md Computes tax and fees. (satisfied: true) -->
    `,
    ),
  );
  function headings(inventory: IEvidenceInventory): string[] {
    return inventory.units
      .filter((unit: IEvidenceUnit): boolean => unit.symbol === "h2")
      .map((unit: IEvidenceUnit): string => unit.id);
  }
  const unitIds: string[] = headings(rules);
  const reference: IEvidenceGraphReference = {
    severity: "error",
    inventory: rules,
    unitIds,
    resolutions: await EvidenceTestGraph.resolveDeclarations(
      hosts,
      rules,
      unitIds,
    ),
    reviewResolutions: await EvidenceTestGraph.resolveReviews(
      hosts,
      rules,
      unitIds,
    ),
    requireReview: true,
    requireSatisfied: true,
  };
  const claim: IEvidenceGraphClaim = {
    severity: "error",
    inventory: hosts,
    unitIds: headings(hosts),
    references: [reference],
  };
  const result: IEvidenceGraphResult = EvidenceGraph.evaluate({
    claims: [claim],
  });
  TestValidator.equals(
    "two separate obligations on different statements",
    result.diagnostics
      .map(
        (entry: IEvidenceDiagnostic): string =>
          `${entry.code}:${entry.location?.range?.start.line ?? 0}`,
      )
      .sort((a: string, b: string): number => a.localeCompare(b)),
    ["graph-missing-review:5", "graph-unsatisfied:2"],
  );
  TestValidator.equals(
    "aggregate still covers both items",
    EvidenceTestGraph.obligation(result, 0, 0).coveredUnitIds.length,
    2,
  );
  reference.requireReview = false;
  reference.requireSatisfied = false;
  TestValidator.equals(
    "explicitly disabled",
    EvidenceGraph.evaluate({ claims: [claim] }).diagnostics,
    [],
  );
  reference.requireSatisfied = true;
  reference.uniqueEvidence = true;
  const unique: IEvidenceGraphResult = EvidenceGraph.evaluate({
    claims: [claim],
  });
  TestValidator.equals(
    "both children have two owners",
    unique.diagnostics
      .map((entry: IEvidenceDiagnostic): string => entry.code)
      .sort((a: string, b: string): number => a.localeCompare(b)),
    ["graph-unique-evidence", "graph-unique-evidence", "graph-unsatisfied"],
  );
}

import {
  EvidenceGraph,
  EvidencePhpAdapter,
  EvidenceTypeScriptAdapter,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates PHP selectors as required cross-language references.
 *
 * Selected PHP units need evidence, and a retained review alone must not cover
 * an obligation.
 *
 * 1. Extract PHP units and matching TypeScript claims for every selector.
 * 2. Evaluate present and absent acknowledgements.
 * 3. Verify review-only references remain missing.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates TypeScript claims against PHP references for every selector with present and absent acknowledgements and a review-only reference.
 * @evidence contracts/testing.md#independent-expectations Missing units are the fixture's declared PHP units; a retained review never covers by contract.
 * @evidence contracts/testing.md#distinguishing-cases Covers every PHP selector covered and missing, and the review-only case that must stay missing.
 * @evidence contracts/testing.md#execution-ownership The exported test_php_graph is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_php_graph(): Promise<void> {
  const reference = await new EvidencePhpAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Contract.php",
      dedent`
    <?php
    class Contract {}
    function run() { return 1; }
    const value = 1;
  `,
    ),
  );
  const claims = await new EvidenceTypeScriptAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Claims.ts",
      dedent`
    /** @evidence ./Contract.php#Contract Verifies the type. (satisfied: true) */
    export class TypeClaim {}
    /** @evidence ./Contract.php#run Verifies the operation. (satisfied: true) */
    export function runClaim() {}
    /** @evidence ./Contract.php#value Verifies the value. (satisfied: true) */
    export const valueClaim = 1;
  `,
    ),
  );

  TestValidator.equals(
    "complete reference extraction",
    reference.diagnostics,
    [],
  );
  for (const symbol of ["type", "function", "property"] as const) {
    const unitIds = reference.units
      .filter((unit) => unit.symbol === symbol)
      .map((unit) => unit.id);
    TestValidator.equals(`undocumented ${symbol} selected`, unitIds.length, 1);
    for (const acknowledged of [true, false]) {
      const claim = structuredClone(claims);
      claim.declarations = acknowledged
        ? claim.declarations.filter((item) =>
            item.target.endsWith(
              symbol === "type"
                ? "#Contract"
                : symbol === "function"
                  ? "#run"
                  : "#value",
            ),
          )
        : [];
      const graph = EvidenceGraph.evaluate({
        claims: [
          {
            severity: "error",
            inventory: claim,
            unitIds: claim.units.map((unit) => unit.id),
            references: [
              {
                severity: "error",
                inventory: reference,
                unitIds,
                resolutions: await EvidenceTestGraph.resolveDeclarations(
                  claim,
                  reference,
                  unitIds,
                ),
              },
            ],
          },
        ],
      });
      TestValidator.equals(
        `${symbol} cross-language coverage ${acknowledged}`,
        graph.success,
        acknowledged,
      );
      TestValidator.equals(
        `${symbol} exact missing population`,
        EvidenceTestGraph.obligation(graph, 0, 0).missingUnitIds,
        acknowledged ? [] : unitIds,
      );
    }
  }
  const review = await new EvidencePhpAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Review.php",
      dedent`
    <?php
    /** @evidenceReview ./Contract.php#run Reviewed without an acknowledgement. */
    function review() { return 1; }
  `,
    ),
  );
  TestValidator.equals(
    "review is separate from evidence",
    review.declarations,
    [],
  );
  TestValidator.equals("review is retained", review.reviews.length, 1);
  const functions = reference.units
    .filter((unit) => unit.symbol === "function")
    .map((unit) => unit.id);
  const graph = EvidenceGraph.evaluate({
    claims: [
      {
        severity: "error",
        inventory: review,
        unitIds: review.units.map((unit) => unit.id),
        references: [
          {
            severity: "error",
            inventory: reference,
            unitIds: functions,
            resolutions: [],
            reviewResolutions: await EvidenceTestGraph.resolveReviews(
              review,
              reference,
              functions,
            ),
          },
        ],
      },
    ],
  });
  TestValidator.equals(
    "review never supplies missing coverage",
    EvidenceTestGraph.obligation(graph, 0, 0).missingUnitIds,
    functions,
  );
}

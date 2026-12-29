import {
  EvidenceGraph,
  EvidenceKotlinAdapter,
  EvidenceTypeScriptAdapter,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates Kotlin selector coverage, including undocumented and review-only
 * claims.
 *
 * Reviews are recorded independently and cannot satisfy missing reference
 * evidence.
 *
 * 1. Select each Kotlin symbol kind. 2. Evaluate covered and uncovered claims. 3.
 *    Require review-only claims to retain missing IDs.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates TypeScript claims against Kotlin references for each selector, including undocumented and review-only claims.
 * @evidence contracts/testing.md#independent-expectations Missing IDs are the fixture's declared units; reviews never count as evidence by contract.
 * @evidence contracts/testing.md#distinguishing-cases Covers each Kotlin selector covered and uncovered, and review-only claims that keep units missing.
 * @evidence contracts/testing.md#execution-ownership The exported test_kotlin_graph is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_kotlin_graph(): Promise<void> {
  const reference = await new EvidenceKotlinAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Contract.kt",
      dedent`
    class Contract
    fun run() = 1
    val value = 1
  `,
    ),
  );
  const claims = await new EvidenceTypeScriptAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Claims.ts",
      dedent`
    /** @evidence ./Contract.kt#Contract Verifies the type. (satisfied: true) */
    export class TypeClaim {}
    /** @evidence ./Contract.kt#run Verifies the operation. (satisfied: true) */
    export function runClaim() {}
    /** @evidence ./Contract.kt#value Verifies the value. (satisfied: true) */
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
  const review = await new EvidenceKotlinAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Review.kt",
      dedent`
    /** @evidenceReview ./Contract.kt#run Reviewed without an acknowledgement. */
    fun review() = 1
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

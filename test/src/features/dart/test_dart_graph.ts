import {
  EvidenceGraph,
  EvidenceDartAdapter,
  EvidenceTypeScriptAdapter,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates Dart type, function, and property coverage across a TypeScript
 * claim.
 *
 * Each selected reference kind remains an obligation without evidence, and
 * review metadata is tracked separately from acknowledgement.
 *
 * 1. Analyze one Dart type, function, and property plus TypeScript claims for each
 *    target.
 * 2. Evaluate covered and uncovered graph states for every symbol kind and compare
 *    exact missing IDs.
 * 3. Resolve a review-only Dart annotation and require it to leave the referenced
 *    function missing.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates TypeScript claims against Dart type, function and property references in covered and uncovered states, plus a review-only annotation.
 * @evidence contracts/testing.md#independent-expectations Missing IDs are the fixture's declared units; a review must not count as acknowledgement by contract.
 * @evidence contracts/testing.md#distinguishing-cases Covers each Dart selector kind and the review-only case that must leave the function missing.
 * @evidence contracts/testing.md#execution-ownership The exported test_dart_graph is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_dart_graph(): Promise<void> {
  const reference = await new EvidenceDartAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Contract.dart",
      dedent`
    class Contract {}
    int run() => 1;
    final value = 1;
  `,
    ),
  );
  const claims = await new EvidenceTypeScriptAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Claims.ts",
      dedent`
    /** @evidence ./Contract.dart#Contract Verifies the type. (satisfied: true) */
    export class TypeClaim {}
    /** @evidence ./Contract.dart#run Verifies the operation. (satisfied: true) */
    export function runClaim() {}
    /** @evidence ./Contract.dart#value Verifies the value. (satisfied: true) */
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
  const review = await new EvidenceDartAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Review.dart",
      dedent`
    /** @evidenceReview ./Contract.dart#run Reviewed without an acknowledgement. */
    int review() => 1;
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

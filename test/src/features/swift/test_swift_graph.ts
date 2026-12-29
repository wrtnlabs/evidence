import {
  EvidenceGraph,
  EvidenceSwiftAdapter,
  EvidenceTypeScriptAdapter,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates every selected Swift declaration as a reference.
 *
 * Evidence covers a selector while a review-only target remains missing.
 *
 * 1. Evaluate acknowledged and undocumented selectors.
 * 2. Verify exact missing populations and review behavior.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates TypeScript claims against Swift references for each selector with acknowledged and undocumented units, and a review-only reference.
 * @evidence contracts/testing.md#independent-expectations Missing units are the fixture's declared Swift units; reviews never cover by contract.
 * @evidence contracts/testing.md#distinguishing-cases Covers each Swift selector covered and missing, and the review-only case that must stay missing.
 * @evidence contracts/testing.md#execution-ownership The exported test_swift_graph is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_swift_graph(): Promise<void> {
  const reference = await new EvidenceSwiftAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Contract.swift",
      dedent`
    public struct Contract {}
    public func run() -> Int { 1 }
    public let value = 1
  `,
    ),
  );
  const claims = await new EvidenceTypeScriptAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Claims.ts",
      dedent`
    /** @evidence ./Contract.swift#Contract Verifies the type. (satisfied: true) */
    export class TypeClaim {}
    /** @evidence ./Contract.swift#run Verifies the operation. (satisfied: true) */
    export function runClaim() {}
    /** @evidence ./Contract.swift#value Verifies the value. (satisfied: true) */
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
  const review = await new EvidenceSwiftAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/Review.swift",
      dedent`
    /** @evidenceReview ./Contract.swift#run Reviewed without an acknowledgement. */
    public func review() -> Int { 1 }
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

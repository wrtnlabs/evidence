import {
  EvidenceGdscriptAdapter,
  EvidenceGraph,
  EvidenceTypeScriptAdapter,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceGraphResult,
  IEvidenceInventory,
  IEvidenceUnit,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates GDScript selectors as cross-language reference obligations and
 * verifies review-only tags never cover missing units.
 *
 * 1. Extract `type`, `function`, and `property` units from a GDScript file and
 *    matching TypeScript claims.
 * 2. Evaluate each symbol selector both acknowledged and unacknowledged, requiring
 *    exact pass/fail outcomes and missing unit lists.
 * 3. Evaluate a GDScript `@evidenceReview` without `@evidence` and require the
 *    referenced function to remain uncovered.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates TypeScript claims against GDScript references for every symbol selector and verifies review-only tags do not cover.
 * @evidence contracts/testing.md#independent-expectations Expected coverage and missing populations come directly from the fixture's declared GDScript units and graph rules.
 * @evidence contracts/testing.md#distinguishing-cases Covers type, function, and property selectors both covered and missing, plus review-only non-coverage.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdscript_graph is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdscript_graph(): Promise<void> {
  const reference: IEvidenceInventory =
    await new EvidenceGdscriptAdapter().analyze(
      EvidenceTestSourceSnapshot.create(
        "src/contract.gd",
        dedent`
          class_name Contract
          func run() -> int:
          	return 1
          var value: int = 1
        `,
      ),
    );
  const claims: IEvidenceInventory =
    await new EvidenceTypeScriptAdapter().analyze(
      EvidenceTestSourceSnapshot.create(
        "src/claims.ts",
        dedent`
          /** @evidence ./contract.gd#Contract Verifies the script class. (satisfied: true) */
          export class TypeClaim {}
          /** @evidence ./contract.gd#Contract.run Verifies the method. (satisfied: true) */
          export function runClaim() {}
          /** @evidence ./contract.gd#Contract.value Verifies the property. (satisfied: true) */
          export const valueClaim = 1;
        `,
      ),
    );

  TestValidator.equals(
    "complete GDScript reference",
    reference.diagnostics,
    [],
  );
  const symbols: readonly ("type" | "function" | "property")[] = [
    "type",
    "function",
    "property",
  ];
  for (const symbol of symbols) {
    const unitIds: string[] = reference.units
      .filter((unit: IEvidenceUnit): boolean => unit.symbol === symbol)
      .map((unit: IEvidenceUnit): string => unit.id);
    TestValidator.equals(`selected ${symbol} count`, unitIds.length, 1);
    for (const acknowledged of [true, false]) {
      const claim: IEvidenceInventory = structuredClone(claims);
      claim.declarations = acknowledged
        ? claim.declarations.filter((item): boolean =>
            item.target.endsWith(
              symbol === "type"
                ? "#Contract"
                : symbol === "function"
                  ? "#Contract.run"
                  : "#Contract.value",
            ),
          )
        : [];
      const graph: IEvidenceGraphResult = EvidenceGraph.evaluate({
        claims: [
          {
            severity: "error",
            inventory: claim,
            unitIds: claim.units.map((unit: IEvidenceUnit): string => unit.id),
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
        `${symbol} exact missing units`,
        EvidenceTestGraph.obligation(graph, 0, 0).missingUnitIds,
        acknowledged ? [] : unitIds,
      );
    }
  }

  const review: IEvidenceInventory =
    await new EvidenceGdscriptAdapter().analyze(
      EvidenceTestSourceSnapshot.create(
        "src/review.gd",
        dedent`
          ## @evidenceReview ./contract.gd#Contract.run Reviewed without acknowledgement.
          func check() -> void:
          	pass
        `,
      ),
    );
  TestValidator.equals(
    "review creates no declaration",
    review.declarations,
    [],
  );
  TestValidator.equals("review is retained", review.reviews.length, 1);
  const functions: string[] = reference.units
    .filter((unit: IEvidenceUnit): boolean => unit.symbol === "function")
    .map((unit: IEvidenceUnit): string => unit.id);
  const graph: IEvidenceGraphResult = EvidenceGraph.evaluate({
    claims: [
      {
        severity: "error",
        inventory: review,
        unitIds: review.units.map((unit: IEvidenceUnit): string => unit.id),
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

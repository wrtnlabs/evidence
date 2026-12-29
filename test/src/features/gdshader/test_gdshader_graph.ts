import {
  EvidenceGdscriptAdapter,
  EvidenceGdshaderAdapter,
  EvidenceGraph,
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
 * Evaluates GDShader selectors referenced from GDScript claims and verifies
 * review-only tags never satisfy missing coverage.
 *
 * 1. Extract `type`, `function`, and `property` units from a `.gdshader` file and
 *    matching GDScript claims referencing those shader targets.
 * 2. Evaluate each symbol selector both acknowledged and unacknowledged, requiring
 *    exact pass/fail outcomes and missing unit lists.
 * 3. Evaluate a GDShader `@evidenceReview` without `@evidence` and require the
 *    referenced function to remain uncovered.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates GDScript claims against GDShader references for every symbol selector and verifies review-only tags do not cover.
 * @evidence contracts/testing.md#independent-expectations Expected coverage and missing populations come directly from the fixture's declared GDShader units and graph rules.
 * @evidence contracts/testing.md#distinguishing-cases Covers cross-language GDScript-to-GDShader citations for type, function, and property selectors both covered and missing, plus review-only non-coverage.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdshader_graph is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdshader_graph(): Promise<void> {
  const reference: IEvidenceInventory =
    await new EvidenceGdshaderAdapter().analyze(
      EvidenceTestSourceSnapshot.create(
        "shaders/flash.gdshader",
        dedent`
          shader_type canvas_item;
          struct Surface { float alpha; };
          uniform float strength = 0.0;
          void fragment() {}
        `,
      ),
    );
  const claims: IEvidenceInventory =
    await new EvidenceGdscriptAdapter().analyze(
      EvidenceTestSourceSnapshot.create(
        "scripts/hit_flash.gd",
        dedent`
          class_name HitFlash

          ## @evidence ../shaders/flash.gdshader#Surface Maps the shader surface payload. (satisfied: true)
          class SurfaceBinding:
          	pass

          ## @evidence ../shaders/flash.gdshader#fragment Triggers the fragment pass. (satisfied: true)
          func play() -> void:
          	pass

          ## @evidence ../shaders/flash.gdshader#strength Drives the strength uniform. (satisfied: true)
          ## @evidence ../shaders/flash.gdshader#Surface.alpha Configures alpha. (satisfied: true)
          var strength: float = 0.0
        `,
      ),
    );

  TestValidator.equals(
    "complete GDShader reference",
    reference.diagnostics,
    [],
  );
  TestValidator.equals("complete GDScript claims", claims.diagnostics, []);

  const symbols: readonly ("type" | "function" | "property")[] = [
    "type",
    "function",
    "property",
  ];
  for (const symbol of symbols) {
    const unitIds: string[] = reference.units
      .filter((unit: IEvidenceUnit): boolean => unit.symbol === symbol)
      .map((unit: IEvidenceUnit): string => unit.id);
    TestValidator.predicate(`selected ${symbol} nonempty`, unitIds.length > 0);
    for (const acknowledged of [true, false]) {
      const claim: IEvidenceInventory = structuredClone(claims);
      claim.declarations = acknowledged
        ? claim.declarations.filter((item): boolean =>
            symbol === "type"
              ? item.target.endsWith("#Surface")
              : symbol === "function"
                ? item.target.endsWith("#fragment")
                : item.target.endsWith("#strength") ||
                  item.target.endsWith("#Surface.alpha"),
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
        `${symbol} GDScript-to-GDShader coverage ${acknowledged}`,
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
    await new EvidenceGdshaderAdapter().analyze(
      EvidenceTestSourceSnapshot.create(
        "shaders/review.gdshader",
        dedent`
          shader_type canvas_item;
          /** @evidenceReview ./flash.gdshader#fragment Reviewed without acknowledgement. */
          void fragment() {}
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

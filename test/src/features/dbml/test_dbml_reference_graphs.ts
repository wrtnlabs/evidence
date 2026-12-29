import {
  EvidenceAccessor,
  EvidenceDbmlAdapter,
  EvidenceGraph,
  EvidenceTypeScriptAdapter,
  EvidenceFingerprint,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates each DBML model, column, and relation target from a TypeScript
 * claim.
 *
 * Evidence and review have distinct graph roles, including when a review
 * fingerprint is current or deliberately stale.
 *
 * 1. Select one DBML unit of each reference symbol and calculate its fingerprint.
 * 2. Evaluate evidence, review-only, absent, reviewed, and stale-review TypeScript
 *    claims for each target.
 * 3. Require only evidence and current required reviews to pass, while absent and
 *    review-only cases retain the selected unit as missing.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates TypeScript claims against DBML model, column and relation targets with evidence, review-only, absent, reviewed and stale-review annotations.
 * @evidence contracts/testing.md#independent-expectations Fingerprints are computed independently with EvidenceFingerprint before the claims are written; pass and fail follow the review contract.
 * @evidence contracts/testing.md#distinguishing-cases Covers each DBML selector with all five annotation states.
 * @evidence contracts/testing.md#execution-ownership The exported test_dbml_reference_graphs is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_dbml_reference_graphs(): Promise<void> {
  const reference = await new EvidenceDbmlAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "schema.dbml",
      dedent`
    Table users { id int }
    Table posts { user_id int }
    Ref owner: posts.user_id > users.id
  `,
    ),
  );
  TestValidator.equals("reference schema complete", reference.diagnostics, []);
  const selected = [
    reference.units.find(
      (unit) => unit.symbol === "model" && unit.identity.at(-1) === "posts",
    ),
    reference.units.find(
      (unit) => unit.symbol === "column" && unit.identity.at(-1) === "user_id",
    ),
    reference.units.find((unit) => unit.symbol === "relation"),
  ];
  for (const unit of selected) {
    if (unit === undefined) throw new Error("Expected each DBML selector.");
    const target = `./schema.dbml#${EvidenceAccessor.format(unit.identity)}`;
    const fingerprint = EvidenceFingerprint.inspect(
      reference,
      unit.id,
    ).fingerprint;
    for (const kind of [
      "evidence",
      "evidenceReview",
      "absent",
      "reviewed",
      "stale",
    ]) {
      const reviewed = kind === "reviewed" || kind === "stale";
      const answer: string = `@evidence ${target} Checks the declared schema contract. (satisfied: true)`;
      const documentation: string = reviewed
        ? `${answer}\n * @evidenceReview ${target} #${kind === "stale" ? "0000000" : fingerprint} Reviewed the current schema.`
        : kind === "absent"
          ? "No acknowledgement."
          : kind === "evidenceReview"
            ? `@evidenceReview ${target} #${fingerprint} Checks the declared schema contract.`
            : answer;
      const claim = await new EvidenceTypeScriptAdapter().analyze(
        EvidenceTestSourceSnapshot.create(
          "contract.ts",
          dedent`
        /** ${documentation} */
        export function verify(): void {}
      `,
        ),
      );
      const result = EvidenceGraph.evaluate({
        claims: [
          {
            severity: "error",
            inventory: claim,
            unitIds: claim.units.map((entry) => entry.id),
            references: [
              {
                severity: "error",
                inventory: reference,
                requireReview: reviewed,
                unitIds: [unit.id],
                resolutions: await EvidenceTestGraph.resolveDeclarations(
                  claim,
                  reference,
                  [unit.id],
                ),
                reviewResolutions: await EvidenceTestGraph.resolveReviews(
                  claim,
                  reference,
                  [unit.id],
                ),
              },
            ],
          },
        ],
      });
      TestValidator.equals(
        `${unit.symbol} reference ${kind}`,
        result.success,
        kind === "evidence" || kind === "reviewed",
      );
      if (kind === "evidenceReview" || kind === "absent")
        TestValidator.equals(
          `${unit.symbol} missing evidence remains visible`,
          EvidenceTestGraph.obligation(result, 0, 0).missingUnitIds,
          [unit.id],
        );
    }
  }
}

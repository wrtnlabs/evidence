import {
  EvidenceFingerprint,
  EvidenceGraph,
  EvidenceJavaScriptAdapter,
  EvidenceMarkdownAdapter,
} from "@wrtnlabs/evidence";
import type { IEvidenceInventory, IEvidenceUnit } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates JavaScript type, function, and property coverage and fingerprints.
 *
 * Exact host selection governs graph obligations while evidence prose remains
 * outside implementation scope.
 *
 * 1. Evaluate each symbol kind with and without acknowledgement.
 * 2. Compare missing IDs.
 * 3. Verify source-scope fingerprints.
 *
 * @evidence contracts/testing.md#behavioral-verification Builds JavaScript and counterpart inventories, evaluates covered and uncovered graphs for each selector kind, and asserts success and the exact missing units, plus fingerprint stability across an evidence-prose-only edit.
 * @evidence contracts/testing.md#independent-expectations Missing units are the fixture's declared units; fingerprint expectations are relational (stable for a prose-only edit).
 * @evidence contracts/testing.md#distinguishing-cases Covers every JavaScript selector kind in covered and missing directions. Extraction details are owned by the units and hosts tests.
 * @evidence contracts/testing.md#execution-ownership The exported test_javascript_graph is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_javascript_graph(): Promise<void> {
  const requirements = await new EvidenceMarkdownAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "docs/requirements.md",
      dedent`
        ## Service {#service}

        The service is public.

        ## Run {#run}

        The operation runs.

        ## Value {#value}

        The value is exported.
      `,
    ),
  );
  const implementation = await new EvidenceJavaScriptAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/contracts.mjs",
      dedent`
        /** @evidence docs/requirements.md#service Implements the public type. (satisfied: true) */
        export class Service {}

        /** @evidence docs/requirements.md#run Implements the operation. (satisfied: true) */
        export function run() { return 1; }

        /** @evidence docs/requirements.md#value Implements the exported value. (satisfied: true) */
        export const value = 1;
      `,
    ),
  );
  const requirementUnits = [
    requireUnit(requirements, "service"),
    requireUnit(requirements, "run"),
    requireUnit(requirements, "value"),
  ];
  const implementationUnits = [
    requireUnit(implementation, "Service"),
    requireUnit(implementation, "run"),
    requireUnit(implementation, "value"),
  ];
  const resolutions = await EvidenceTestGraph.resolveDeclarations(
    implementation,
    requirements,
    requirementUnits.map((unit) => unit.id),
  );

  const complete = EvidenceGraph.evaluate({
    claims: [
      {
        severity: "error",
        inventory: implementation,
        unitIds: implementationUnits.map((unit) => unit.id),
        references: [
          {
            severity: "error",
            inventory: requirements,
            unitIds: requirementUnits.map((unit) => unit.id),
            resolutions,
          },
        ],
      },
    ],
  });
  TestValidator.equals("complete JavaScript graph", complete.success, true);

  // Removing each symbol kind's acknowledgement exposes its exact requirement.
  for (const required of requirementUnits) {
    const anchor = required.identity.at(-1) ?? required.name;
    const missing = structuredClone(implementation);
    missing.declarations = missing.declarations.filter(
      (declaration) => !declaration.target.endsWith(`#${anchor}`),
    );
    const partial = EvidenceGraph.evaluate({
      claims: [
        {
          severity: "error",
          inventory: missing,
          unitIds: implementationUnits.map((unit) => unit.id),
          references: [
            {
              severity: "error",
              inventory: requirements,
              unitIds: requirementUnits.map((unit) => unit.id),
              resolutions: await EvidenceTestGraph.resolveDeclarations(
                missing,
                requirements,
                requirementUnits.map((unit) => unit.id),
              ),
            },
          ],
        },
      ],
    });
    TestValidator.equals(
      `missing ${anchor} acknowledgement`,
      EvidenceTestGraph.obligation(partial, 0, 0).missingUnitIds,
      [required.id],
    );
  }

  const original = await fingerprintInventory(
    "Returns the value.",
    "return 1;",
  );
  const editedReason = await fingerprintInventory(
    "Explains the same implementation differently.",
    "return 1;",
  );
  const editedBody = await fingerprintInventory(
    "Returns the value.",
    "return 2;",
  );
  const originalUnit = requireUnit(original, "run");
  const reasonUnit = requireUnit(editedReason, "run");
  const bodyUnit = requireUnit(editedBody, "run");

  TestValidator.equals(
    "evidence metadata preserves fingerprint",
    EvidenceFingerprint.inspect(original, originalUnit.id).fingerprint,
    EvidenceFingerprint.inspect(editedReason, reasonUnit.id).fingerprint,
  );
  TestValidator.notEquals(
    "implementation change moves fingerprint",
    EvidenceFingerprint.inspect(original, originalUnit.id).fingerprint,
    EvidenceFingerprint.inspect(editedBody, bodyUnit.id).fingerprint,
  );
}

async function fingerprintInventory(
  reason: string,
  statement: string,
): Promise<IEvidenceInventory> {
  return new EvidenceJavaScriptAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/fingerprint.mjs",
      dedent`
        /** @evidence docs/requirements.md#run ${reason} */
        export function run() { ${statement} }
      `,
    ),
  );
}

function requireUnit(
  inventory: IEvidenceInventory,
  name: string,
): IEvidenceUnit {
  const unit = inventory.units.find(
    (candidate) =>
      candidate.name === name || candidate.identity.at(-1) === name,
  );
  if (unit === undefined)
    throw new Error(`Missing JavaScript graph unit: ${name}`);
  return unit;
}

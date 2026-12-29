import {
  EvidenceFingerprint,
  EvidenceGoAdapter,
  EvidenceGraph,
  EvidenceMarkdownAdapter,
} from "@wrtnlabs/evidence";
import type { IEvidenceInventory, IEvidenceUnit } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates Go type, function, and property evidence with semantic
 * fingerprints.
 *
 * Reciprocal coverage uses the exact selected units and evidence prose does not
 * change implementation identity.
 *
 * 1. Build covered and uncovered claims by symbol.
 * 2. Compare missing IDs.
 * 3. Verify a prose-only edit preserves fingerprints.
 *
 * @evidence contracts/testing.md#behavioral-verification Builds Go and counterpart inventories, evaluates covered and uncovered graphs for each selector kind, and asserts success and the exact missing units, plus fingerprint stability across an evidence-prose-only edit.
 * @evidence contracts/testing.md#independent-expectations Missing units are the fixture's declared units; fingerprint expectations are relational (stable for a prose-only edit).
 * @evidence contracts/testing.md#distinguishing-cases Covers every Go selector kind in covered and missing directions. Extraction details are owned by the units and hosts tests.
 * @evidence contracts/testing.md#execution-ownership The exported test_go_graph is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_go_graph(): Promise<void> {
  const requirements = await new EvidenceMarkdownAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "docs/requirements.md",
      dedent`
        ## Service {#service}

        The service is public.

        ## Run {#run}

        The operation runs.

        ## Value {#value}

        The value is public.
      `,
    ),
  );
  const implementation = await new EvidenceGoAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/contracts.go",
      dedent`
        package contracts

        // @evidence docs/requirements.md#service Implements the public type. (satisfied: true)
        type Service struct{}

        // @evidence docs/requirements.md#run Implements the operation. (satisfied: true)
        func Run() {}

        // @evidence docs/requirements.md#value Implements the public value. (satisfied: true)
        var Value = 1
      ` + "\n",
    ),
  );
  const requirementUnits = [
    requireUnit(requirements, "service"),
    requireUnit(requirements, "run"),
    requireUnit(requirements, "value"),
  ];
  const implementationUnits = [
    requireUnit(implementation, "Service"),
    requireUnit(implementation, "Run"),
    requireUnit(implementation, "Value"),
  ];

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
            resolutions: await EvidenceTestGraph.resolveDeclarations(
              implementation,
              requirements,
              requirementUnits.map((unit) => unit.id),
            ),
          },
        ],
      },
    ],
  });
  TestValidator.equals("complete Go graph", complete.success, true);

  // Removing any common symbol kind's acknowledgement exposes that requirement.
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
      `missing Go ${anchor} acknowledgement`,
      EvidenceTestGraph.obligation(partial, 0, 0).missingUnitIds,
      [required.id],
    );
  }

  const original = await fingerprintInventory(
    "Implements the rule.",
    "return 1",
  );
  const editedReason = await fingerprintInventory(
    "Explains the same implementation differently.",
    "return 1",
  );
  const editedBody = await fingerprintInventory(
    "Implements the rule.",
    "return 2",
  );
  const originalUnit = requireUnit(original, "Run");
  const reasonUnit = requireUnit(editedReason, "Run");
  const bodyUnit = requireUnit(editedBody, "Run");

  TestValidator.equals(
    "Go evidence metadata preserves fingerprint",
    EvidenceFingerprint.inspect(original, originalUnit.id).fingerprint,
    EvidenceFingerprint.inspect(editedReason, reasonUnit.id).fingerprint,
  );
  TestValidator.notEquals(
    "Go implementation moves fingerprint",
    EvidenceFingerprint.inspect(original, originalUnit.id).fingerprint,
    EvidenceFingerprint.inspect(editedBody, bodyUnit.id).fingerprint,
  );

  // A sibling specification in one declaration group has its own fingerprint.
  const groupedOriginal = await groupedInventory(1);
  const groupedEdited = await groupedInventory(2);
  const firstOriginal = requireUnit(groupedOriginal, "First");
  const firstEdited = requireUnit(groupedEdited, "First");
  TestValidator.equals(
    "Go grouped declaration fingerprint isolation",
    EvidenceFingerprint.inspect(groupedOriginal, firstOriginal.id).fingerprint,
    EvidenceFingerprint.inspect(groupedEdited, firstEdited.id).fingerprint,
  );
}

async function fingerprintInventory(
  reason: string,
  statement: string,
): Promise<IEvidenceInventory> {
  return new EvidenceGoAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/fingerprint.go",
      dedent`
        package contracts

        // @evidence docs/requirements.md#run ${reason}
        func Run() int {
            ${statement}
        }
      `,
    ),
  );
}

async function groupedInventory(second: number): Promise<IEvidenceInventory> {
  return new EvidenceGoAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/grouped.go",
      dedent`
        package contracts

        const (
            First = 1
            Second = ${second}
        )
      ` + "\n",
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
  if (unit === undefined) throw new Error(`Missing Go graph unit: ${name}`);
  return unit;
}

import {
  EvidenceFingerprint,
  EvidenceGraph,
  EvidenceMarkdownAdapter,
  EvidencePythonAdapter,
} from "@wrtnlabs/evidence";
import type { IEvidenceInventory, IEvidenceUnit } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates Python evidence hosts against Markdown requirements and
 * fingerprints.
 *
 * A type, function docstring, and property comment acknowledge separate
 * requirements, allowing graph coverage and semantic-change behavior to be
 * checked independently.
 *
 * 1. Analyze the requirement document and Python implementation, then require
 *    complete graph coverage.
 * 2. Remove each acknowledgement in turn and verify the corresponding requirement
 *    is the exact missing obligation.
 * 3. Compare function fingerprints after metadata-only and implementation-body
 *    edits, preserving the former and changing the latter.
 *
 * @evidence contracts/testing.md#behavioral-verification Analyzes a Markdown requirement document and Python implementation, evaluates the graph, removes each acknowledgement in turn, and compares function fingerprints across edits.
 * @evidence contracts/testing.md#independent-expectations Each missing requirement is the exact unit whose acknowledgement was removed; fingerprint expectations are relational (stable for metadata, changed for the body).
 * @evidence contracts/testing.md#distinguishing-cases Covers type, function docstring and property comment acknowledgements, removal of each one in turn, and metadata-only versus implementation-body edits.
 * @evidence contracts/testing.md#execution-ownership The exported test_python_graph is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_python_graph(): Promise<void> {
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
  const implementation = await new EvidencePythonAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/contracts.py",
      dedent`
        # @evidence docs/requirements.md#service Implements the public type. (satisfied: true)
        class Service:
            pass

        def run():
            """@evidence docs/requirements.md#run Implements the operation. (satisfied: true)"""
            return 1

        # @evidence docs/requirements.md#value Implements the public value. (satisfied: true)
        value = 1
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
  TestValidator.equals("complete Python graph", complete.success, true);

  // Removing any symbol kind's acknowledgement exposes that exact requirement.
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
      `missing Python ${anchor} acknowledgement`,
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
  const originalUnit = requireUnit(original, "run");
  const reasonUnit = requireUnit(editedReason, "run");
  const bodyUnit = requireUnit(editedBody, "run");

  TestValidator.equals(
    "Python evidence metadata preserves fingerprint",
    EvidenceFingerprint.inspect(original, originalUnit.id).fingerprint,
    EvidenceFingerprint.inspect(editedReason, reasonUnit.id).fingerprint,
  );
  TestValidator.notEquals(
    "Python implementation moves fingerprint",
    EvidenceFingerprint.inspect(original, originalUnit.id).fingerprint,
    EvidenceFingerprint.inspect(editedBody, bodyUnit.id).fingerprint,
  );
}

async function fingerprintInventory(
  reason: string,
  statement: string,
): Promise<IEvidenceInventory> {
  return new EvidencePythonAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/fingerprint.py",
      dedent`
        def run():
            """@evidence docs/requirements.md#run ${reason}"""
            ${statement}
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
  if (unit === undefined) throw new Error(`Missing Python graph unit: ${name}`);
  return unit;
}

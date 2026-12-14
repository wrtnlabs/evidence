import { EvidenceAdapterCertification } from "../../internal/certification/EvidenceAdapterCertification";
import { EvidenceAdapterCertificationFixtures } from "../../internal/certification/EvidenceAdapterCertificationFixtures";

/**
 * Applies the shared adapter certification contract to GDScript.
 *
 * The GDScript fixture defines expected inventory, graph failure, mutation, and
 * fingerprint behavior for the certified `.gd` extraction contract.
 *
 * 1. Locate the GDScript fixture in the shared certification catalog.
 * 2. Run inventory, graph, failure, fingerprint, and ambiguity checks against the
 *    fixture.
 * 3. Require every shared certification gate to pass.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs the shared adapter certification harness for GDScript (inventory, graph, failures, fingerprint, and ambiguity).
 * @evidence contracts/testing.md#independent-expectations Expected units, hosts, declarations, and failure codes are specified in the GDScript fixture independently of the adapter.
 * @evidence contracts/testing.md#distinguishing-cases Covers the shared cross-language certification gates for GDScript; GDScript-specific constructs are owned by the other test_gdscript_* files.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdscript_certification is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdscript_certification(): Promise<void> {
  const fixture = EvidenceAdapterCertificationFixtures.all().find(
    (item): boolean => item.type === "gdscript",
  );
  if (fixture === undefined)
    throw new Error("GDScript certification fixture is missing.");

  EvidenceAdapterCertification.assertInventory(
    fixture,
    await EvidenceAdapterCertification.analyze(fixture),
  );
  await EvidenceAdapterCertification.assertGraph(fixture);
  await EvidenceAdapterCertification.assertFailures(fixture);
  await EvidenceAdapterCertification.assertFingerprint(fixture);
  await EvidenceAdapterCertification.assertAmbiguity(fixture);
}

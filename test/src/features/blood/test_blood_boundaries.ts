import { EvidenceBloodAdapter, EvidenceInventory } from "@wrtnlabs/evidence";
import type {
  IEvidenceDiagnostic,
  IEvidenceInventory,
  IEvidenceUnit,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Keeps ineligible Blood annotations visible and isolates source failures.
 *
 * Earlier qualified declarations depend on later owners. Reopening a namespace
 * can withdraw both earlier and later members through every alias.
 *
 * 1. Cite from a namespace, a withdrawn member and a private member. Require
 *    unsupported hosts at all three lines and no accepted statements.
 * 2. Withdraw the first namespace on reopening. Require only the function in the
 *    second namespace to remain selectable through either filename.
 * 3. Combine an unreadable path, a syntax error and a valid file. Require
 *    independent findings, an incomplete inventory and the valid function.
 *
 * @evidence contracts/testing.md#behavioral-verification Checks diagnostic locations, rejected citations, alias resolution, exact eligibility and partial results from the real adapter.
 * @evidence contracts/testing.md#independent-expectations Line numbers follow the three explicit tags. Only beta.open has no private or withdrawn owner and only good is readable in the second snapshot.
 * @evidence contracts/testing.md#distinguishing-cases Separates scope, withdrawal and privacy from valid ownership, and discovery errors from parse errors. The graph test covers repair.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor runs this test in process against the pinned parser and in-memory snapshots.
 */
export async function test_blood_boundaries(): Promise<void> {
  const adapter: EvidenceBloodAdapter = new EvidenceBloodAdapter();
  const aliases: string[] = ["lib.blood", "alias.blood"];
  const inventory: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "lib.blood",
      dedent`
      /// @evidence rules.md#scope Wrong scope.
      namespace alpha
      /// @evidence rules.md#withdrawn Wrong owner.
      fn Line.total() {}
      /// @internal
      struct Line {}
      /// @evidence rules.md#private Wrong visibility.
      fn Secret.read() {}
      priv struct Secret {}
      namespace beta
      fn open() {}
      /// @internal
      namespace alpha
      fn later() {}
    `,
      aliases,
    ),
  );
  TestValidator.equals("known public surface", inventory.complete, true);
  TestValidator.equals("no accepted citations", inventory.declarations, []);
  TestValidator.equals(
    "ineligible tags",
    inventory.diagnostics
      .map(
        (d: IEvidenceDiagnostic): string =>
          `${d.code} at ${d.location?.range?.start.line ?? "unknown"}`,
      )
      .sort((a: string, b: string): number => a.localeCompare(b)),
    [
      "unsupported-annotation-host at 1",
      "unsupported-annotation-host at 3",
      "unsupported-annotation-host at 7",
    ],
  );
  const index: EvidenceInventory = new EvidenceInventory([inventory]);
  const ids: string[] = inventory.units.map(
    (unit: IEvidenceUnit): string => unit.id,
  );
  const selected: IEvidenceUnit[] = index.select(ids).units;
  TestValidator.equals(
    "surviving declarations",
    selected.map((unit: IEvidenceUnit): string[] => unit.identity),
    [["beta", "open"]],
  );
  TestValidator.equals(
    "private member is absent",
    inventory.units.some(
      (unit: IEvidenceUnit): boolean => unit.name === "read",
    ),
    false,
  );
  for (const alias of aliases)
    TestValidator.equals(
      "same owner through " + alias,
      index
        .resolve({ file: "/project/" + alias, segments: ["beta", "open"] }, ids)
        .units.map((unit: IEvidenceUnit): string => unit.id),
      selected.map((unit: IEvidenceUnit): string => unit.id),
    );
  const partial: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.fail(
      EvidenceTestSourceSnapshot.combine([
        EvidenceTestSourceSnapshot.create("bad.blood", "fn broken( {"),
        EvidenceTestSourceSnapshot.create("ok.blood", "fn good() {}"),
      ]),
      {
        code: "path-unreadable",
        path: "/project/lost.blood",
        message: "Missing input.",
      },
    ),
  );
  TestValidator.equals("unreadable inputs", partial.complete, false);
  TestValidator.equals(
    "independent findings",
    partial.diagnostics.map((d: IEvidenceDiagnostic): string => d.code),
    [
      "blood-parse-incomplete",
      "inventory-incomplete",
      "source-path-unreadable",
    ],
  );
  TestValidator.equals(
    "valid sibling",
    partial.units.map((unit: IEvidenceUnit): string => unit.name),
    ["good"],
  );
}

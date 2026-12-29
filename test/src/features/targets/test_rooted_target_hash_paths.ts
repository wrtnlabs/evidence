import { EvidenceCommand } from "@wrtnlabs/evidence";
import type {
  IEvidenceCheckReport,
  IEvidenceCommandResult,
  IEvidenceConfig,
  IEvidenceInspection,
  IEvidenceInspectReport,
  IEvidenceListItem,
  IEvidenceListReport,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import typia from "typia";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Cites, lists, and inspects Markdown and CSV files whose paths contain `#`.
 *
 * Anchors and row keys never contain `#`, so a rooted target's segment follows
 * its last `#`, and a whole target naming a selected file cites that file.
 * Before this rule, the first `#` split `docs/c#-guide.md` into the file
 * `docs/c` and the anchor `-guide.md`, so every target `list` printed for such
 * a file failed in `inspect`, and no citation could reach it.
 *
 * 1. Configure a Markdown claim with separate evidence and two references: a CSV
 *    ledger `ledger/q#1.csv` and a Markdown specification `spec/r#1.md`. An
 *    evidence document's H1 owns the claim heading in `docs/c#-guide.md`; the
 *    other claim heading cites inline.
 * 2. Run the full check and require exit 0 with every reference unit covered,
 *    which needs the H1 owner, the row citations, and the whole-file
 *    specification citation to resolve and to route to the right reference.
 * 3. List every target and require the README spellings: each path keeps its `#`,
 *    followed by `#` and the anchor or key.
 * 4. Inspect every listed target and require exactly its own listed unit.
 * 5. Focus the check on `ledger/q#1.csv#section` and require it to count only that
 *    covered row.
 * 6. Inspect negatives:
 *
 *    - `docs/c#-guide.md#missing` is a missing member of the claim file, not a
 *         missing file `docs/c`.
 *    - `docs/c` is a missing file.
 *    - `ledger/q#1.csv#bad"key` stays malformed in the CSV population.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceCommand check, list, inspect and focused check over real files whose paths contain '#', asserting parsed JSON reports; the first-'#' split fails the check, every inspection and the negative statuses.
 * @evidence contracts/testing.md#independent-expectations Expected targets and statuses follow the README rule that rooted paths keep '#', the segment follows the last '#', and a whole selected file is cited as a file; the list-to-inspect round trip requires each listed target to resolve to its own unit ID.
 * @evidence contracts/testing.md#distinguishing-cases Covers file, heading and row targets, an evidence-file H1 owner, affinity across a CSV and a Markdown reference, a focused check, a missing anchor of an existing file, the prefix that the first-'#' split used to name, and a malformed key; ambiguous and root-level readings belong to test_rooted_target_hash_readings.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor discovers the exported test_rooted_target_hash_paths under test/src/features, and it calls EvidenceCommand.run in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_rooted_target_hash_paths(): Promise<void> {
  const config: IEvidenceConfig = {
    claims: [
      {
        type: "markdown",
        files: ["docs/*.md"],
        symbol: "h2",
        evidenceFiles: ["evidence/*.md"],
        reference: [
          { type: "csv", files: ["ledger/*.csv"], key: "id" },
          { type: "markdown", files: ["spec/*.md"] },
        ],
      },
    ],
  };
  await EvidenceTestFileSystem.experiment(
    "rooted-target-hash-paths",
    {
      "evidence.config.json": JSON.stringify(config),
      "ledger/q#1.csv": "id,heading\nsection,guide\nnotes,ordinary\n",
      "spec/r#1.md": dedent`
        # Rules

        ## Startup {#startup}

        Start from a clean state.
      `,
      "docs/c#-guide.md": dedent`
        ## Startup notes

        A normal Markdown document.
      `,
      "docs/ordinary-guide.md": dedent`
        ## Ordinary notes

        <!-- @evidence ledger/q#1.csv#notes Describes the ordinary notes. (satisfied: true) -->
        <!-- @evidence spec/r#1.md#startup Follows the startup rule. (satisfied: true) -->
      `,
      "evidence/guide.md": dedent`
        # docs/c#-guide.md#startup-notes

        ## @evidence ledger/q#1.csv#section

        Records the guide section.

        - satisfied: true

        ## @evidence spec/r#1.md

        Follows every rule of the specification.

        - satisfied: true
      `,
    },
    async (directory: string): Promise<void> => {
      const check: IEvidenceCheckReport =
        typia.json.assertParse<IEvidenceCheckReport>(
          (await run(directory, ["--format", "json"])).stdout,
        );
      TestValidator.equals(
        "every reference unit is covered",
        [check.exitCode, check.counts.missingUnits],
        [0, 0],
      );

      const listing: IEvidenceListReport =
        typia.json.assertParse<IEvidenceListReport>(
          (await run(directory, ["list", "--format", "json"])).stdout,
        );
      TestValidator.equals(
        "listed targets keep each path's '#'",
        listing.items
          .map((item: IEvidenceListItem): string => item.target)
          .sort((left: string, right: string): number =>
            left < right ? -1 : left > right ? 1 : 0,
          ),
        [
          "docs/c#-guide.md",
          "docs/c#-guide.md#startup-notes",
          "docs/ordinary-guide.md",
          "docs/ordinary-guide.md#ordinary-notes",
          "ledger/q#1.csv",
          "ledger/q#1.csv#notes",
          "ledger/q#1.csv#section",
          "spec/r#1.md",
          "spec/r#1.md#rules",
          "spec/r#1.md#startup",
        ],
      );
      for (const item of listing.items) {
        const inspected: IEvidenceInspectReport = await inspect(
          directory,
          item.target,
        );
        TestValidator.equals(
          `inspect ${item.target}`,
          inspected.inspections.flatMap((entry: IEvidenceInspection) =>
            entry.units.map((unit) => unit.item.unitId),
          ),
          [item.unitId],
        );
      }

      const focused: IEvidenceCheckReport =
        typia.json.assertParse<IEvidenceCheckReport>(
          (
            await run(directory, [
              "--only",
              "ledger/q#1.csv#section",
              "--format",
              "json",
            ])
          ).stdout,
        );
      TestValidator.equals(
        "focused row",
        [focused.exitCode, focused.counts.units, focused.counts.coveredUnits],
        [0, 1, 1],
      );

      TestValidator.equals(
        "missing anchor of a file containing '#'",
        statuses(await inspect(directory, "docs/c#-guide.md#missing"), "claim"),
        ["missing-member"],
      );
      TestValidator.equals(
        "prefix before the first '#' is no file",
        statuses(await inspect(directory, "docs/c"), "claim"),
        ["missing-file"],
      );
      TestValidator.equals(
        "malformed key keeps its repair",
        statuses(await inspect(directory, 'ledger/q#1.csv#bad"key'), "csv"),
        ["malformed"],
      );
    },
  );
}

/** Runs one command in the fixture directory. */
async function run(
  directory: string,
  args: string[],
): Promise<IEvidenceCommandResult> {
  return EvidenceCommand.run(args, directory);
}

/** Inspects one target through the JSON command report. */
async function inspect(
  directory: string,
  target: string,
): Promise<IEvidenceInspectReport> {
  return typia.json.assertParse<IEvidenceInspectReport>(
    (await run(directory, ["inspect", target, "--format", "json"])).stdout,
  );
}

/** Returns the statuses of inspections in the claim role or a reference type. */
function statuses(
  report: IEvidenceInspectReport,
  scope: "claim" | "csv",
): string[] {
  return report.inspections
    .filter((entry: IEvidenceInspection): boolean =>
      scope === "claim"
        ? entry.scope.role === "claim"
        : entry.scope.role === "reference" && entry.scope.type === scope,
    )
    .map((entry: IEvidenceInspection): string => entry.status);
}

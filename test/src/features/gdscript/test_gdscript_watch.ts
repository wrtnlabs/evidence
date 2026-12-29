import { EvidenceChecker, EvidenceWatcher } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { join } from "node:path";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Rebuilds GDScript coverage across watched source and configuration edits.
 *
 * Added scripts, syntax errors, repairs, and selector reconfigurations must
 * match a fresh check on every cycle.
 *
 * 1. Start `EvidenceWatcher` on a passing GDScript reference config and compare
 *    each cycle against `EvidenceChecker.check`.
 * 2. Add an uncovered `.gd` file, then break its syntax, verifying failure and
 *    incompleteness.
 * 3. Repair the file to only private members, then change the selector to `type`,
 *    verifying recovery.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceWatcher across five GDScript edit cycles and asserts each cycle's status and report equality with a fresh check.
 * @evidence contracts/testing.md#independent-expectations Every cycle report is verified against an independent one-shot EvidenceChecker.check run on the same files.
 * @evidence contracts/testing.md#distinguishing-cases Covers initial pass, added file failing coverage, syntax error causing incompleteness, repair recovery, and selector reconfiguration.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdscript_watch is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdscript_watch(): Promise<void> {
  await EvidenceTestFileSystem.experiment(
    "gdscript-watch",
    {
      "evidence.config.ts": dedent`
        export default { claims: [{ type: "typescript", files: ["claims.ts"], reference: { type: "gdscript", files: ["scripts/*.gd"], symbol: "property" } }] };
      `,
      "claims.ts": dedent`
        /** @evidence ./scripts/player.gd#Player Covers the player script class and properties. (satisfied: true) */
        export function claim() {}
      `,
      "scripts/player.gd": "class_name Player\nvar hp: int = 100\n",
    },
    async (directory: string): Promise<void> => {
      const file: string = join(directory, "evidence.config.ts");
      const watcher: EvidenceWatcher = new EvidenceWatcher(file, {
        pollIntervalMilliseconds: 10,
        debounceMilliseconds: 10,
      });
      try {
        await watcher.watch(async (cycle): Promise<void> => {
          if (cycle.status === "failed") throw new Error(cycle.message);
          TestValidator.equals(
            `fresh GDScript cycle ${cycle.cycle}`,
            cycle.report,
            await EvidenceChecker.check(file),
          );
          if (cycle.cycle === 1) {
            TestValidator.equals(
              "initial GDScript coverage",
              cycle.success,
              true,
            );
            await EvidenceTestFileSystem.save(directory, {
              "scripts/extra.gd": "var extra: int = 2\n",
            });
          } else if (cycle.cycle === 2) {
            TestValidator.equals(
              "new undocumented property invalidates coverage",
              cycle.success,
              false,
            );
            await EvidenceTestFileSystem.save(directory, {
              "scripts/extra.gd": "func broken(:\n\tpass\n",
            });
          } else if (cycle.cycle === 3) {
            TestValidator.equals(
              "syntax failure produces incomplete status",
              cycle.status,
              "incomplete",
            );
            await EvidenceTestFileSystem.save(directory, {
              "scripts/extra.gd": "var _private_only: int = 2\n",
            });
          } else if (cycle.cycle === 4) {
            TestValidator.equals(
              "repaired source recovers",
              cycle.success,
              true,
            );
            await EvidenceTestFileSystem.save(directory, {
              "evidence.config.ts": dedent`
                export default { claims: [{ type: "typescript", files: ["claims.ts"], reference: { type: "gdscript", files: ["scripts/*.gd"], symbol: "type" } }] };
              `,
            });
          } else {
            TestValidator.equals("reconfigured cycle count", cycle.cycle, 5);
            TestValidator.equals(
              "reselected type coverage passes",
              cycle.success,
              true,
            );
            await watcher.close();
          }
        });
      } finally {
        await watcher.close();
      }
    },
  );
}

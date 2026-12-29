import { EvidenceChecker, EvidenceWatcher } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { join } from "node:path";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Rebuilds GDShader coverage across watched source and configuration edits.
 *
 * Added shaders, syntax failures, repairs, and selector changes must match a
 * fresh check on every watch cycle.
 *
 * 1. Start `EvidenceWatcher` on a passing GDScript-to-GDShader config and compare
 *    each cycle against `EvidenceChecker.check`.
 * 2. Add an uncovered `.gdshader` file, then break its syntax, verifying failure
 *    and incompleteness.
 * 3. Repair the file to only a stage-internal `varying`, then reselect `type`,
 *    verifying recovery.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceWatcher across five GDShader edit cycles and asserts each cycle's status and report equality with a fresh check.
 * @evidence contracts/testing.md#independent-expectations Every cycle report is verified against an independent one-shot EvidenceChecker.check run on the same files.
 * @evidence contracts/testing.md#distinguishing-cases Covers initial pass, added file failing coverage, syntax error causing incompleteness, repair recovery, and selector reconfiguration.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdshader_watch is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdshader_watch(): Promise<void> {
  await EvidenceTestFileSystem.experiment(
    "gdshader-watch",
    {
      "evidence.config.ts": dedent`
        export default { claims: [{ type: "gdscript", files: ["scripts/*.gd"], reference: { type: "gdshader", files: ["shaders/*.gdshader"], symbol: "property" } }] };
      `,
      "scripts/flash.gd": dedent`
        class_name Flash
        ## @evidence ../shaders/flash.gdshader#Surface Covers Surface and its fields. (satisfied: true)
        func apply() -> void:
        	pass
      `,
      "shaders/flash.gdshader":
        "shader_type canvas_item;\nstruct Surface { float alpha; };\n",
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
            `fresh GDShader cycle ${cycle.cycle}`,
            cycle.report,
            await EvidenceChecker.check(file),
          );
          if (cycle.cycle === 1) {
            TestValidator.equals(
              "initial GDShader coverage",
              cycle.success,
              true,
            );
            await EvidenceTestFileSystem.save(directory, {
              "shaders/extra.gdshader":
                "shader_type canvas_item;\nuniform float extra = 1.0;\n",
            });
          } else if (cycle.cycle === 2) {
            TestValidator.equals(
              "new undocumented uniform invalidates coverage",
              cycle.success,
              false,
            );
            await EvidenceTestFileSystem.save(directory, {
              "shaders/extra.gdshader":
                "shader_type canvas_item;\nvoid broken( {\n",
            });
          } else if (cycle.cycle === 3) {
            TestValidator.equals(
              "syntax failure produces incomplete status",
              cycle.status,
              "incomplete",
            );
            await EvidenceTestFileSystem.save(directory, {
              "shaders/extra.gdshader":
                "shader_type canvas_item;\nvarying float internal_only;\n",
            });
          } else if (cycle.cycle === 4) {
            TestValidator.equals(
              "repaired source recovers",
              cycle.success,
              true,
            );
            await EvidenceTestFileSystem.save(directory, {
              "evidence.config.ts": dedent`
                export default { claims: [{ type: "gdscript", files: ["scripts/*.gd"], reference: { type: "gdshader", files: ["shaders/*.gdshader"], symbol: "type" } }] };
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

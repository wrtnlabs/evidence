import { TestValidator } from "@nestia/e2e";
import { EvidenceWatcher } from "@wrtnlabs/evidence";
import type { IEvidenceConfig } from "@wrtnlabs/evidence";
import { unlink } from "node:fs/promises";
import { join } from "node:path";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Replaces valid JSON results with parse and deletion failures, then recovers
 * on repair.
 *
 * The watcher must publish the current JSON configuration state rather than
 * retain a prior successful report when its only configuration file becomes
 * unusable.
 *
 * 1. Start from a JSON configuration whose Markdown source cites its target and
 *    require the initial cycle to complete.
 * 2. Replace the configuration with malformed JSON and require a failed cycle.
 * 3. Delete the malformed configuration and require another failed cycle.
 * 4. Recreate the original JSON content and require a complete recovery cycle
 *    before closing the watcher.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs a watcher over a JSON configuration through malformed, deleted and restored states and asserts each cycle.
 * @evidence contracts/testing.md#independent-expectations Expectations follow the contract that the current configuration state is published, never a stale success.
 * @evidence contracts/testing.md#distinguishing-cases Covers success, malformed JSON, deletion and recovery.
 * @evidence contracts/testing.md#execution-ownership The exported test_watch_json_config is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_watch_json_config(): Promise<void> {
  const config: IEvidenceConfig = {
    claims: [
      {
        type: "markdown",
        files: ["source.md"],
        reference: { type: "markdown", files: ["target.md"] },
      },
    ],
  };
  const content = JSON.stringify(config);
  await EvidenceTestFileSystem.experiment(
    "json-watch",
    {
      "evidence.json": content,
      "source.md":
        "# Source\n<!-- @evidence target.md#target Implements the target. (satisfied: true) -->\n",
      "target.md": "# Target\n",
    },
    async (directory) => {
      const file = join(directory, "evidence.json");
      const watcher = new EvidenceWatcher(file, {
        pollIntervalMilliseconds: 10,
        debounceMilliseconds: 10,
      });
      try {
        await watcher.watch(async (cycle) => {
          if (cycle.cycle === 1) {
            TestValidator.equals(
              "initial JSON analysis",
              cycle.status,
              "complete",
            );
            await EvidenceTestFileSystem.save(directory, {
              "evidence.json": "{",
            });
          } else if (cycle.cycle === 2) {
            TestValidator.equals(
              "malformed JSON fails",
              cycle.status,
              "failed",
            );
            await unlink(file);
          } else if (cycle.cycle === 3) {
            TestValidator.equals("deleted JSON fails", cycle.status, "failed");
            await EvidenceTestFileSystem.save(directory, {
              "evidence.json": content,
            });
          } else {
            TestValidator.equals(
              "recreated JSON recovers",
              cycle.status,
              "complete",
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

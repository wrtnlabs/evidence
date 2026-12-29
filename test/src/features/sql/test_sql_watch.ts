import { EvidenceChecker, EvidenceWatcher } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { join } from "node:path";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Rebuilds SQL coverage as watched sources and selectors change.
 *
 * Each watch report must reflect newly selected files, syntax failures,
 * repairs, and a changed selector instead of stale state.
 *
 * 1. Start with covered SQL input and compare cycles to a fresh check.
 * 2. Add an undocumented model, then make it malformed.
 * 3. Repair the source and reselect types, requiring recovery in each case.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceWatcher over a SQL project through the authored file changes and asserts each published cycle.
 * @evidence contracts/testing.md#independent-expectations Every completed check cycle's report is compared with a fresh one-shot EvidenceChecker run on the same files; per-cycle status expectations follow the authored edits.
 * @evidence contracts/testing.md#distinguishing-cases Covers an undocumented model (failing coverage), a malformed source (incomplete), repair and a selector change.
 * @evidence contracts/testing.md#execution-ownership The exported test_sql_watch is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_sql_watch(): Promise<void> {
  await EvidenceTestFileSystem.experiment(
    "sql-watch",
    {
      "evidence.config.ts": dedent`
      export default { claims: [{ type: "typescript", files: ["claims.ts"], reference: { type: "sql", files: ["contracts/*.sql"], symbol: "column" } }] };
    `,
      "claims.ts": dedent`
      /** @evidence ./contracts/Contract.sql#CONTRACT Implements the contract. (satisfied: true) */
      export function claim() {}
    `,
      "contracts/Contract.sql": "CREATE TABLE contract (value INTEGER);\n",
    },
    async (directory) => {
      const file = join(directory, "evidence.config.ts");
      const watcher = new EvidenceWatcher(file, {
        pollIntervalMilliseconds: 10,
        debounceMilliseconds: 10,
      });
      try {
        await watcher.watch(async (cycle) => {
          if (cycle.status === "failed") throw new Error(cycle.message);
          TestValidator.equals(
            `fresh SQL cycle ${cycle.cycle}`,
            cycle.report,
            await EvidenceChecker.check(file),
          );
          if (cycle.cycle === 1) {
            TestValidator.equals("initial SQL coverage", cycle.success, true);
            await EvidenceTestFileSystem.save(directory, {
              "contracts/Extra.sql": "CREATE TABLE extra (id INTEGER);\n",
            });
          } else if (cycle.cycle === 2) {
            TestValidator.equals(
              "new undocumented declaration invalidates coverage",
              cycle.success,
              false,
            );
            await EvidenceTestFileSystem.save(directory, {
              "contracts/Extra.sql": "CREATE TABLE broken (\n",
            });
          } else if (cycle.cycle === 3) {
            TestValidator.equals(
              "syntax failure replaces prior inventory",
              cycle.status,
              "incomplete",
            );
            await EvidenceTestFileSystem.save(directory, {
              "contracts/Extra.sql":
                "-- @internal Retired table.\nCREATE TABLE extra (id INTEGER);\n",
            });
          } else if (cycle.cycle === 4) {
            TestValidator.equals(
              "repaired source recovers",
              cycle.success,
              true,
            );
            await EvidenceTestFileSystem.save(directory, {
              "evidence.config.ts": dedent`
            export default { claims: [{ type: "typescript", files: ["claims.ts"], reference: { type: "sql", files: ["contracts/*.sql"], symbol: "model" } }] };
          `,
            });
          } else {
            TestValidator.equals(
              "configuration reselects SQL types",
              cycle.cycle,
              5,
            );
            TestValidator.equals("fresh type coverage", cycle.success, true);
            await watcher.close();
          }
        });
      } finally {
        await watcher.close();
      }
    },
  );
}

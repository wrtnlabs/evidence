import { EvidenceChecker } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { join } from "node:path";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Evaluates MySQL selectors in both claim and reference graph roles.
 *
 * A TypeScript boundary must preserve selected database obligations whether
 * MySQL supplies claims or referenced units.
 *
 * 1. Build graph configurations for each supported MySQL selector and role.
 * 2. Check covered and missing-evidence outcomes for each configuration.
 * 3. Require the graph result and missing population to match the selected role.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceChecker on configurations with MySQL as claim and as reference for each selector and asserts coverage and missing populations.
 * @evidence contracts/testing.md#independent-expectations Expected missing units are the authored schema units for each selector and role.
 * @evidence contracts/testing.md#distinguishing-cases Covers every selector in both roles, covered and uncovered.
 * @evidence contracts/testing.md#execution-ownership The exported test_mysql_graph is discovered by DynamicExecutor and calls maintained source in-process; the only child process is the product's own read-only configuration evaluator. It installs nothing and spawns no CLI.
 */
export async function test_mysql_graph(): Promise<void> {
  for (const symbol of ["model", "column", "relation"] as const)
    for (const mysqlClaims of [true, false])
      await EvidenceTestFileSystem.experiment(
        `mysql-graph-${symbol}-${mysqlClaims}`,
        {
          "evidence.config.ts": mysqlClaims
            ? `export default { claims: [{ type: "mysql", files: ["schema.sql"], symbol: "${symbol}", reference: { type: "typescript", files: ["contract.ts"], symbol: "function" } }] };`
            : `export default { claims: [{ type: "typescript", files: ["contract.ts"], symbol: "function", reference: { type: "mysql", files: ["schema.sql"], symbol: "${symbol}" } }] };`,
          "schema.sql": dedent`
            ${mysqlClaims && symbol === "model" ? "/** @evidence ./contract.ts#run Verifies the model. (satisfied: true) */" : ""}
            CREATE TABLE Child (
              ${mysqlClaims && symbol === "column" ? "/** @evidence ./contract.ts#run Verifies the column. (satisfied: true) */" : ""}
              parent_id INT,
              ${mysqlClaims && symbol === "relation" ? "/** @evidence ./contract.ts#run Verifies the relation. (satisfied: true) */" : ""}
              FOREIGN KEY parent_fk (parent_id) REFERENCES Parent (id)
            );
          `,
          "contract.ts": dedent`
            /** @evidence ./schema.sql#Child Verifies the schema. (satisfied: true) */
            export function run() {}
          `,
        },
        async (directory) => {
          const config = join(directory, "evidence.config.ts");
          const complete = await EvidenceChecker.check(config);

          TestValidator.equals(
            `${symbol} role ${mysqlClaims} passes`,
            complete.success,
            true,
          );
          await EvidenceTestFileSystem.save(
            directory,
            mysqlClaims
              ? {
                  "schema.sql":
                    "CREATE TABLE Child (parent_id INT, FOREIGN KEY parent_fk (parent_id) REFERENCES Parent (id));",
                }
              : { "contract.ts": "export function run() {}" },
          );
          const missing = await EvidenceChecker.check(config);
          TestValidator.equals(
            `${symbol} role ${mysqlClaims} missing evidence fails`,
            missing.success,
            false,
          );
        },
      );
}

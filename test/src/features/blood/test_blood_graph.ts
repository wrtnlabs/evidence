import { EvidenceChecker } from "@wrtnlabs/evidence";
import type {
  EvidenceCommandExitCode,
  IEvidenceConfig,
  IEvidenceCheckReport,
  IEvidenceDiagnostic,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { join } from "node:path";
import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Checks Blood in both directions through real configuration and discovery.
 *
 * A Markdown citation covers a Blood struct, its field and a dotted method. The
 * method must independently answer the Markdown requirement.
 *
 * 1. Check a valid chain with CRLF documentation and literal annotation text.
 * 2. Remove the status, detach the comment and add an uncovered sibling. Require
 *    the corresponding diagnostic after each isolated edit.
 * 3. Break the syntax, then restore the original file and require recovery.
 *
 * @evidence contracts/testing.md#behavioral-verification Invokes the checker on a two-way Blood and Markdown graph and checks coverage, diagnostic codes, failure and recovery.
 * @evidence contracts/testing.md#independent-expectations The scope has three declarations and one independent rule. The sibling is outside the cited struct and each edit changes one premise.
 * @evidence contracts/testing.md#distinguishing-cases Contrasts a complete graph, omitted status, blank-line detachment, new obligation, malformed file and recovery. The surface test covers visibility.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor runs this exported test with a disposable project and the real in-process checker.
 */
export async function test_blood_graph(): Promise<void> {
  const config: IEvidenceConfig = {
    claims: [
      {
        type: "markdown",
        files: ["guide.md"],
        symbol: "h2",
        reference: {
          type: "blood",
          files: ["*.blood"],
          symbol: ["type", "function", "property"],
        },
      },
      {
        type: "blood",
        files: ["*.blood"],
        symbol: "function",
        reference: {
          type: "markdown",
          files: ["rules.md"],
          symbol: "h2",
          checklist: true,
        },
      },
    ],
  };
  const source: string = dedent`
    namespace cart
    struct Line { amount: i32 }
    /// Display \u{1F4DD}
    /// @evidence rules.md#total Describes the line. (satisfied: true)
    fn Line.show(item: Line) -> str { r#"@evidence rules.md#fake Inert."# }
  `.replaceAll("\n", "\r\n");
  await EvidenceTestFileSystem.experiment(
    "blood-graph",
    {
      "evidence.config.json": JSON.stringify(config),
      "guide.md":
        "## Sale\n<!-- @evidence ./cart.blood#cart.Line Documents each line. (satisfied: true) -->\n",
      "rules.md": "## Total\nDescribe the line.\n",
      "cart.blood": source,
    },
    async (directory: string): Promise<void> => {
      const file: string = join(directory, "evidence.config.json");
      const initial: IEvidenceCheckReport = await EvidenceChecker.check(file);
      TestValidator.equals("valid Blood graph", initial.diagnostics, []);
      TestValidator.equals(
        "struct, field, method and rule",
        initial.counts.coveredUnits,
        4,
      );
      const scenarios: [string, string[], number, EvidenceCommandExitCode][] = [
        [
          source.replace(" (satisfied: true)", ""),
          ["graph-missing-satisfaction"],
          4,
          1,
        ],
        [
          source.replace("fn Line.show", "\r\nfn Line.show"),
          [
            "unsupported-annotation-host",
            "unsupported-annotation-host",
            "graph-checklist-missing",
          ],
          3,
          1,
        ],
        [
          source + "\r\nconst Extra: i32 = 2\r\n",
          ["graph-missing-acknowledgement"],
          4,
          1,
        ],
        [
          source + "\r\nfn broken( {",
          [
            "inventory-incomplete",
            "blood-parse-incomplete",
            "inventory-incomplete",
            "blood-parse-incomplete",
          ],
          0,
          2,
        ],
      ];
      for (const [content, codes, covered, exit] of scenarios) {
        await EvidenceTestFileSystem.save(directory, { "cart.blood": content });
        const result: IEvidenceCheckReport = await EvidenceChecker.check(file);
        // Both graph roles inspect the file, so each reports its own input failures.
        TestValidator.equals(
          "diagnostics",
          result.diagnostics.map(
            (diagnostic: IEvidenceDiagnostic): string => diagnostic.code,
          ),
          codes,
        );
        TestValidator.equals(
          "remaining coverage",
          result.counts.coveredUnits,
          covered,
        );
        TestValidator.equals("exit", result.exitCode, exit);
      }
      await EvidenceTestFileSystem.save(directory, { "cart.blood": source });
      TestValidator.equals(
        "recovered graph",
        (await EvidenceChecker.check(file)).exitCode,
        0,
      );
    },
  );
}

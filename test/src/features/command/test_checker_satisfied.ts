import {
  EvidenceChecker,
  EvidenceConfigLoader,
  EvidenceGraphReporter,
  EvidenceQuery,
  EvidenceQueryReporter,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceCheckAnalysis,
  IEvidenceCheckReport,
  IEvidenceDiagnostic,
  IEvidenceGraphReport,
  IEvidenceInspectReport,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { join } from "node:path";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Applies satisfaction policy to each answer in a mixed checklist.
 *
 * Two references read the same statements. Only the first opts out of the
 * default.
 *
 * 1. Combine a true native answer, a false separate answer and an exclusion.
 *    Require one finding with its reason and full coverage in both references.
 * 2. Inspect the false answer and its graph policy, focus on each target, then
 *    change the false answer to true.
 * 3. Check missing, duplicate, invalid and misplaced statuses under warning
 *    severity while keeping the other reference at error.
 * 4. Reject a string value for the boolean policy at configuration load time.
 *
 * @evidence contracts/testing.md#behavioral-verification The checker reads a TypeScript configuration and both carriers. Assertions detect lost false values, incorrect coverage, policy leaks and wrong severity.
 * @evidence contracts/testing.md#independent-expectations Three rules in two references give six answered items. Only the second reference reports the false answer as a failure.
 * @evidence contracts/testing.md#distinguishing-cases Tests a satisfied answer alongside a gap, a permitted exclusion, focused results, corrected prose, missing and invalid markers, a nonboolean option and an explicit opt-out. Adapter tests cover empty reasons.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor discovers this test. It calls the checker, queries and reporters directly within a disposable fixture.
 */
export async function test_checker_satisfied(): Promise<void> {
  const config: string = dedent`
    import type { IEvidenceConfig, IEvidenceMarkdownReference } from "@wrtnlabs/evidence";
    const rules: IEvidenceMarkdownReference = {
      type: "markdown", files: ["docs/rules.md"], symbol: "h2", checklist: true,
    };
    export default {
      claims: [{
        type: "typescript", files: ["src/*.ts"], symbol: "function",
        evidenceFiles: ["predicate/*.md"],
        reference: [{ ...rules, requireSatisfied: false }, { ...rules, severity: "error" }],
      }],
    } satisfies IEvidenceConfig;
  `;
  const source: string = dedent`
    /**
     * @evidence docs/rules.md#refund Returns fees on partial refunds. (satisfied: true)
     * @evidenceExclude docs/rules.md#shipping Digital purchases have no shipping.
     */
    export function checkout(amount: number, fee: number): number {
      return amount + fee;
    }
  `;
  const statement: string = dedent`
    # src/checkout.ts#checkout

    ## @evidence docs/rules.md#receipt

    The receipt still omits the fee. Include the fee in the receipt total.

    - satisfied: false
  `;
  await EvidenceTestFileSystem.experiment(
    "satisfied",
    {
      "evidence.config.ts": config,
      "docs/rules.md": "## Refund\n## Receipt\n## Shipping\n",
      "src/checkout.ts": source,
      "predicate/checkout.md": statement,
    },
    async (directory: string): Promise<void> => {
      const path: string = join(directory, "evidence.config.ts");
      const analysis: IEvidenceCheckAnalysis =
        await EvidenceChecker.analyze(path);
      const report: IEvidenceCheckReport = analysis.report;
      TestValidator.equals("gap fails", report.exitCode, 1);
      TestValidator.equals("answered items", report.counts.coveredUnits, 6);
      TestValidator.equals("one gap", report.diagnostics.length, 1);
      const gap: IEvidenceDiagnostic | undefined = report.diagnostics[0];
      TestValidator.equals("gap diagnostic", gap?.code, "graph-unsatisfied");
      TestValidator.equals("strict reference", gap?.reference, 1);
      TestValidator.predicate(
        "authored gap",
        gap?.message.includes("The receipt still omits the fee.") === true,
      );
      TestValidator.predicate(
        "physical location",
        gap?.location?.file.endsWith("checkout.md") === true,
      );
      const graph: IEvidenceGraphReport = EvidenceQuery.graph(
        analysis,
        directory,
      );
      TestValidator.equals(
        "explicit opt-out",
        graph.boundaries[0]?.policy.requireSatisfied,
        false,
      );
      TestValidator.equals(
        "default on",
        graph.boundaries[1]?.policy.requireSatisfied,
        true,
      );
      TestValidator.predicate(
        "graph status",
        EvidenceGraphReporter.dot(graph).includes("satisfied: false"),
      );
      const inspection: IEvidenceInspectReport = await EvidenceQuery.inspect(
        analysis,
        directory,
        "docs/rules.md#receipt",
      );
      TestValidator.equals(
        "recorded boolean",
        inspection.inspections[0]?.acknowledgements[0]?.declaration.satisfied,
        false,
      );
      TestValidator.predicate(
        "visible status",
        EvidenceQueryReporter.text(inspection).includes("satisfied: false"),
      );
      const receipt: IEvidenceCheckReport = await EvidenceQuery.check(
        analysis,
        directory,
        ["docs/rules.md#receipt"],
      );
      const refund: IEvidenceCheckReport = await EvidenceQuery.check(
        analysis,
        directory,
        ["docs/rules.md#refund"],
      );
      TestValidator.equals(
        "focused gap",
        receipt.diagnostics[0]?.code,
        "graph-unsatisfied",
      );
      TestValidator.equals("unrelated item passes", refund.exitCode, 0);

      const corrected: string = statement
        .replace(
          "still omits the fee. Include the fee in the receipt total.",
          "includes the fee.",
        )
        .replace("false", "true");
      await EvidenceTestFileSystem.save(directory, {
        "predicate/checkout.md": corrected,
      });
      TestValidator.equals(
        "all applicable rules satisfied",
        (await EvidenceChecker.check(path)).exitCode,
        0,
      );

      await EvidenceTestFileSystem.save(directory, {
        "evidence.config.ts": config.replace('"error"', '"warning"'),
        "src/checkout.ts": source.replace(" (satisfied: true)", ""),
        "predicate/checkout.md": corrected + "\n- satisfied: true\n",
      });
      const warning: IEvidenceCheckReport = await EvidenceChecker.check(path);
      TestValidator.equals("warning exit", warning.exitCode, 0);
      TestValidator.equals(
        "only the strict reference warns",
        warning.counts.warnings,
        2,
      );
      TestValidator.equals(
        "missing inline and duplicate heading",
        warning.diagnostics
          .map((entry: IEvidenceDiagnostic): string => entry.code)
          .sort((a: string, b: string): number => a.localeCompare(b)),
        ["graph-malformed-satisfaction", "graph-missing-satisfaction"],
      );
      await EvidenceTestFileSystem.save(directory, {
        "src/checkout.ts": source.replace("true", "yes"),
        "predicate/checkout.md": corrected + "\nMore prose.\n",
      });
      const malformed: IEvidenceCheckReport = await EvidenceChecker.check(path);
      TestValidator.equals(
        "invalid inline and misplaced heading",
        malformed.diagnostics.map(
          (entry: IEvidenceDiagnostic): string => entry.code,
        ),
        ["graph-malformed-satisfaction", "graph-malformed-satisfaction"],
      );
      await EvidenceTestFileSystem.save(directory, {
        "evidence.config.ts": config
          .replace(" satisfies IEvidenceConfig", "")
          .replace("requireSatisfied: false", 'requireSatisfied: "true"'),
      });
      let failure: string = "";
      try {
        await EvidenceConfigLoader.load(path);
      } catch (error: unknown) {
        if (!(error instanceof Error)) throw error;
        failure = error.message;
      }
      TestValidator.predicate(
        "invalid policy path",
        failure.includes("requireSatisfied"),
      );
    },
  );
}

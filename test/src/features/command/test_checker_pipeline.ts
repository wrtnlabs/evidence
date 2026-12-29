import { EvidenceChecker, EvidenceReporter } from "@wrtnlabs/evidence";
import type { IEvidenceConfigPlan } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";

/**
 * Runs a complete two-reference check through discovery, adapters, graph
 * evaluation, and rendering.
 *
 * One TypeScript function acknowledges both a Markdown requirement and a public
 * TypeScript contract. The report must retain their independently configured
 * indexes, distinguish violations from operational incompleteness, and render a
 * stable representation that command callers can consume.
 *
 * 1. Evaluate the fully annotated fixture and require:
 *
 *    - A successful zero exit with two covered units and no diagnostics.
 *    - The authored claim index 2 and reference indexes 3 and 5 in the report.
 * 2. Render that report as text and JSON; require coverage text, schema version,
 *    and deterministic repeated JSON serialization.
 * 3. Remove both acknowledgements and require two missing units, exit 1, and
 *    diagnostics plus text output that preserve claim, reference, location,
 *    subject, and repair context.
 * 4. Re-evaluate those violations as warnings and require a successful exit with
 *    two warnings.
 * 5. Point a reference at a missing root and require an incomplete exit rather
 *    than treating the lost target population as an empty passing denominator.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs the full check pipeline and renders text and JSON, asserting coverage, authored indexes, diagnostics, exit codes and deterministic serialization.
 * @evidence contracts/testing.md#independent-expectations Expected counts and indexes (claim 2, references 3 and 5) are taken from the authored configuration; text expectations are fragments required by the report contract.
 * @evidence contracts/testing.md#distinguishing-cases Covers fully covered, fully missing, warning-severity and missing-root cases, distinguishing violations from operational incompleteness and errors from warnings.
 * @evidence contracts/testing.md#execution-ownership The exported test_checker_pipeline is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_checker_pipeline(): Promise<void> {
  const location = join(__dirname, `checker ${randomUUID()}`);
  await EvidenceTestFileSystem.experiment(
    location,
    {
      "evidence.config.ts": "export default {};\n",
      "docs/requirements.md": dedent`
        ## Pricing {#pricing}

        Calculate the public price.
      `,
      "contracts/reference.ts": dedent`
        export interface Contract {
          value: number;
        }
      `,
      "src/implementation.ts": dedent`
        /**
         * @evidence docs/requirements.md#pricing Implements the pricing requirement. (satisfied: true)
         * @evidence ../contracts/reference.ts#Contract Implements the public contract. (satisfied: true)
         */
        export function calculate(): number {
          return 1;
        }
      `,
    },
    async (directory) => {
      const plan = createPlan(directory, "error");

      // One declaration host independently satisfies Markdown and TypeScript obligations.
      const passing = await EvidenceChecker.evaluate(plan);
      const passingClaim = passing.report.claims[0];
      if (passingClaim === undefined)
        throw new Error("Missing checker result claim.");
      TestValidator.predicate(
        "complete pipeline succeeds",
        passing.report.success,
      );
      TestValidator.equals("complete exit", passing.report.exitCode, 0);
      TestValidator.equals("configured claim index", passingClaim.claim, 2);
      TestValidator.equals(
        "configured reference indexes",
        passingClaim.obligations.map((obligation) => obligation.reference),
        [3, 5],
      );
      TestValidator.equals(
        "covered units",
        passing.report.counts.coveredUnits,
        2,
      );
      TestValidator.equals(
        "complete diagnostics",
        passing.report.diagnostics,
        [],
      );

      // Text and JSON render the same counts and the versioned JSON is deterministic.
      const text = EvidenceReporter.text(passing.report);
      const json = EvidenceReporter.json(passing.report);
      TestValidator.predicate("text coverage", text.includes("Coverage: 2/2"));
      TestValidator.predicate(
        "json schema",
        json.includes('"schemaVersion": 1'),
      );
      TestValidator.equals(
        "deterministic JSON",
        EvidenceReporter.json(passing.report),
        json,
      );

      // Removing both acknowledgements leaves complete analysis with violations.
      await EvidenceTestFileSystem.save(directory, {
        "src/implementation.ts": dedent`
          export function calculate(): number {
            return 1;
          }
        `,
      });
      const failing = await EvidenceChecker.evaluate(plan);
      TestValidator.equals("violation exit", failing.report.exitCode, 1);
      TestValidator.equals(
        "missing units",
        failing.report.counts.missingUnits,
        2,
      );
      TestValidator.predicate(
        "original diagnostic indexes",
        failing.report.diagnostics.every(
          (diagnostic) =>
            diagnostic.claim === 2 &&
            (diagnostic.reference === 3 || diagnostic.reference === 5),
        ),
      );

      const failingText = EvidenceReporter.text(failing.report);
      TestValidator.predicate(
        "text claim and reference context",
        failingText.includes(
          "claim[2] 'calculator' (typescript) -> reference[3] (markdown)",
        ),
      );
      TestValidator.predicate(
        "text source location",
        failingText.includes("Location:"),
      );
      TestValidator.predicate(
        "text diagnostic subject",
        failingText.includes("Subject:"),
      );
      TestValidator.predicate("text repair", failingText.includes("Repair:"));

      // Warning findings retain a successful process status after complete analysis.
      const warning = await EvidenceChecker.evaluate(
        createPlan(directory, "warning"),
      );
      TestValidator.equals("warning exit", warning.report.exitCode, 0);
      TestValidator.predicate("warning success", warning.report.success);
      TestValidator.equals("warning count", warning.report.counts.warnings, 2);

      // An unreadable reference cannot be mistaken for an empty passing denominator.
      const incomplete = createPlan(directory, "error");
      const incompleteClaim = incomplete.claims[0];
      const firstReference =
        incompleteClaim === undefined
          ? undefined
          : incompleteClaim.references[0];
      if (firstReference === undefined)
        throw new Error("Missing checker fixture reference.");
      firstReference.population.root = "missing-root";

      const partial = await EvidenceChecker.evaluate(incomplete);
      TestValidator.equals("incomplete exit", partial.report.exitCode, 2);
      TestValidator.equals(
        "incomplete status",
        partial.report.status,
        "incomplete",
      );
      TestValidator.predicate(
        "incomplete obligation",
        partial.report.counts.incompleteObligations > 0,
      );
    },
  );
}

function createPlan(
  directory: string,
  severity: "error" | "warning",
): IEvidenceConfigPlan {
  return {
    configFile: join(directory, "evidence.config.ts"),
    claims: [
      {
        index: 2,
        population: {
          name: "calculator",
          type: "typescript",
          files: ["src/**/*.ts"],
          symbol: "function",
          reference: [
            {
              type: "markdown",
              files: ["docs/**/*.md"],
              symbol: "h2",
            },
            {
              type: "typescript",
              files: ["contracts/**/*.ts"],
              symbol: "type",
            },
          ],
        },
        severity,
        symbols: ["function"],
        references: [
          {
            index: 3,
            population: {
              type: "markdown",
              files: ["docs/**/*.md"],
              symbol: "h2",
            },
            severity,
            symbols: ["h2"],
          },
          {
            index: 5,
            population: {
              type: "typescript",
              files: ["contracts/**/*.ts"],
              symbol: "type",
            },
            severity,
            symbols: ["type"],
          },
        ],
      },
    ],
  };
}

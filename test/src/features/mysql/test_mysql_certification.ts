import { EvidenceAccessor, EvidenceMysqlAdapter } from "@wrtnlabs/evidence";
import type { EvidenceDatabaseSymbol } from "@wrtnlabs/evidence";
import { dedent } from "@typia/utils";

import { EvidenceDatabaseAdapterCertification } from "../../internal/certification/EvidenceDatabaseAdapterCertification";
import type { IEvidenceDatabaseAdapterCertification } from "../../internal/certification/IEvidenceDatabaseAdapterCertification";
import type { IEvidenceDatabaseAdapterCertificationUnit } from "../../internal/certification/IEvidenceDatabaseAdapterCertificationUnit";

/**
 * Applies the shared database certification contract to MySQL.
 *
 * The MySQL fixture specifies expected inventory, coverage, failure, ambiguity,
 * and fingerprint behavior at the database adapter boundary.
 *
 * 1. Construct the MySQL certification fixture.
 * 2. Execute the shared database certification suite.
 * 3. Require every declared adapter gate to pass.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs the shared database certification for the MySQL fixture (inventory, graph, failure, fingerprint and ambiguity checks).
 * @evidence contracts/testing.md#independent-expectations The fixture declares the expected surface independently of the adapter; the shared harness compares adapter output against it.
 * @evidence contracts/testing.md#distinguishing-cases Covers the shared certification dimensions for this language; per-feature behavior is owned by the language's other tests.
 * @evidence contracts/testing.md#execution-ownership The exported test_mysql_certification is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_mysql_certification(): Promise<void> {
  const relation = 'foreign-key:["parent_id"]->["Parent"](["id"])';
  const fixture: IEvidenceDatabaseAdapterCertification = {
    type: "mysql",
    adapter: new EvidenceMysqlAdapter(),
    sources: [
      {
        file: "schema.sql",
        content: dedent`
      /* 계약 😀 */

      CREATE TABLE Parent (id INT PRIMARY KEY);
      /** @evidence ./docs/requirements.md#model Verifies the child model. (satisfied: true) */
      CREATE TABLE Child (
        /** @evidence ./docs/requirements.md#column Verifies the parent identifier. (satisfied: true) */
        parent_id INT,
        /** @evidence ./docs/requirements.md#relation Verifies the foreign key. (satisfied: true) */
        FOREIGN KEY (parent_id) REFERENCES Parent (id)
      );
    `,
      },
    ],
    units: [
      unit("model", ["Parent"]),
      unit("column", ["Parent", "id"], "model:Parent"),
      unit("model", ["Child"]),
      unit("column", ["Child", "parent_id"], "model:Child"),
      unit("relation", ["Child", relation], "model:Child"),
    ],
    hosts: [
      { attachment: "attached", units: ["model:Parent"] },
      { attachment: "attached", units: ["column:Parent.id"] },
      { attachment: "attached", units: ["model:Child"] },
      { attachment: "attached", units: ["column:Child.parent_id"] },
      {
        attachment: "attached",
        units: [`relation:${EvidenceAccessor.format(["Child", relation])}`],
      },
    ],
    requirements: [
      { unit: "model:Child", target: "./docs/requirements.md#model" },
      {
        unit: "column:Child.parent_id",
        target: "./docs/requirements.md#column",
      },
      {
        unit: `relation:${EvidenceAccessor.format(["Child", relation])}`,
        target: "./docs/requirements.md#relation",
      },
    ],
    excludedUnits: ["relation:Parent.id"],
    annotationRanges: 3,
    incomplete: {
      sources: [
        {
          file: "schema.sql",
          content:
            "CREATE TABLE t (id INT); ALTER TABLE t ADD COLUMN added INT;",
        },
      ],
      diagnosticCodes: ["sql-unsupported-syntax"],
    },
    malformed: {
      sources: [{ file: "schema.sql", content: "CREATE TABLE t (id INT;" }],
      diagnosticCodes: ["mysql-parse-incomplete"],
    },
    falsePositive: {
      source: {
        file: "schema.sql",
        content: dedent`
      /** @evidence ./docs/requirements.md#attached Verifies the table. */
      CREATE TABLE Source (value TEXT DEFAULT '@evidence ./docs/requirements.md#inert Inert SQL string.');
    `,
      },
      attachedTarget: "./docs/requirements.md#attached",
      unsupportedAnnotations: 0,
    },
    mutation: {
      unit: "model:Child",
      reasonBefore: "Verifies the parent identifier.",
      reasonAfter: "Checks the parent identifier.",
      contentBefore: "parent_id INT",
      contentAfter: "parent_id BIGINT",
    },
  };

  EvidenceDatabaseAdapterCertification.assertInventory(
    fixture,
    await EvidenceDatabaseAdapterCertification.analyze(fixture),
  );
  await EvidenceDatabaseAdapterCertification.assertGraph(fixture);
  await EvidenceDatabaseAdapterCertification.assertFailures(fixture);
  await EvidenceDatabaseAdapterCertification.assertFingerprint(fixture);
  await EvidenceDatabaseAdapterCertification.assertAmbiguity(fixture);
}

/**
 * Creates one MySQL unit expectation independently of parser output.
 *
 * The helper formats the semantic identity once for its key and source address,
 * preserving an explicit parent only for members owned by a model.
 */
function unit(
  symbol: EvidenceDatabaseSymbol,
  identity: string[],
  parent?: string,
): IEvidenceDatabaseAdapterCertificationUnit {
  const accessor = EvidenceAccessor.format(identity);
  return {
    key: `${symbol}:${accessor}`,
    symbol,
    identity,
    sites: 1,
    addresses: [{ file: "schema.sql", accessor }],
    withdrawals: [],
    ...(parent === undefined ? {} : { parent }),
  };
}

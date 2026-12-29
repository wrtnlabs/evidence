import { EvidenceSqliteAdapter } from "@wrtnlabs/evidence";
import { dedent } from "@typia/utils";

import { EvidenceDatabaseAdapterCertification } from "../../internal/certification/EvidenceDatabaseAdapterCertification";
import type { IEvidenceDatabaseAdapterCertification } from "../../internal/certification/IEvidenceDatabaseAdapterCertification";

/**
 * Applies shared database certification to independently specified SQLite
 * behavior.
 *
 * The fixture fixes SQLite inventory, missing-edge, ambiguity, and review
 * fingerprint expectations.
 *
 * 1. Construct the SQLite certification fixture.
 * 2. Run the common database certification suite.
 * 3. Require every declared gate to pass.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs the shared database certification for the SQLite fixture (inventory, graph, failure, fingerprint and ambiguity checks).
 * @evidence contracts/testing.md#independent-expectations The fixture declares the expected surface independently of the adapter; the shared harness compares adapter output against it.
 * @evidence contracts/testing.md#distinguishing-cases Covers the shared certification dimensions for this language; per-feature behavior is owned by the language's other tests.
 * @evidence contracts/testing.md#execution-ownership The exported test_sqlite_certification is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_sqlite_certification(): Promise<void> {
  const fixture: IEvidenceDatabaseAdapterCertification = {
    type: "sqlite",
    adapter: new EvidenceSqliteAdapter(),
    sources: [
      {
        file: "schema.sql",
        content: dedent`
      -- SQLite 계약 😀
      -- @evidence docs/requirements.md#model Describes the table. (satisfied: true)
      CREATE TABLE Account (
        -- @evidence docs/requirements.md#column Describes the owner. (satisfied: true)
        owner INTEGER DEFAULT 1,
        -- @evidence docs/requirements.md#relation Describes the foreign key. (satisfied: true)
        CONSTRAINT owner_link FOREIGN KEY (owner) REFERENCES Owners(id)
      );
    `,
      },
    ],
    units: [
      {
        key: "model:main.account",
        symbol: "model",
        identity: ["main", "account"],
        sites: 1,
        addresses: [
          { file: "schema.sql", accessor: "Account" },
          { file: "schema.sql", accessor: "main.Account" },
        ],
        withdrawals: [],
      },
      {
        key: "column:main.account.owner",
        symbol: "column",
        identity: ["main", "account", "owner"],
        parent: "model:main.account",
        sites: 1,
        addresses: [
          { file: "schema.sql", accessor: "Account.owner" },
          { file: "schema.sql", accessor: "main.Account.owner" },
        ],
        withdrawals: [],
      },
      {
        key: 'relation:main.account["foreign key:owner_link"]',
        symbol: "relation",
        identity: ["main", "account", "foreign key:owner_link"],
        parent: "model:main.account",
        sites: 1,
        addresses: [
          { file: "schema.sql", accessor: 'Account["foreign key:owner_link"]' },
          {
            file: "schema.sql",
            accessor: 'main.Account["foreign key:owner_link"]',
          },
        ],
        withdrawals: [],
      },
    ],
    hosts: [
      { attachment: "attached", units: ["model:main.account"] },
      { attachment: "attached", units: ["column:main.account.owner"] },
      {
        attachment: "attached",
        units: ['relation:main.account["foreign key:owner_link"]'],
      },
    ],
    requirements: [
      { unit: "model:main.account", target: "docs/requirements.md#model" },
      {
        unit: "column:main.account.owner",
        target: "docs/requirements.md#column",
      },
      {
        unit: 'relation:main.account["foreign key:owner_link"]',
        target: "docs/requirements.md#relation",
      },
    ],
    excludedUnits: [],
    annotationRanges: 3,
    incomplete: {
      sources: [
        {
          file: "schema.sql",
          content: "CREATE TABLE derived AS SELECT 1 AS id;",
        },
      ],
      diagnosticCodes: ["unsupported-sqlite-syntax"],
    },
    malformed: {
      sources: [
        { file: "schema.sql", content: "CREATE TABLE malformed (id INTEGER," },
      ],
      diagnosticCodes: ["sqlite-parse-incomplete"],
    },
    falsePositive: {
      source: {
        file: "schema.sql",
        content: dedent`
      -- @evidence docs/requirements.md#attached Real documentation.
      CREATE TABLE Plain (text_value TEXT DEFAULT '@evidence docs/requirements.md#literal Inert text.');
      -- @evidence docs/requirements.md#detached Detached comment.
    `,
      },
      attachedTarget: "docs/requirements.md#attached",
      unsupportedAnnotations: 1,
    },
    mutation: {
      unit: "model:main.account",
      reasonBefore: "Describes the owner.",
      reasonAfter: "Explains the owner.",
      contentBefore: "DEFAULT 1",
      contentAfter: "DEFAULT 2",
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

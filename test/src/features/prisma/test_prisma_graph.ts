import {
  EvidenceFingerprint,
  EvidenceGraph,
  EvidenceMarkdownAdapter,
  EvidencePrismaAdapter,
  EvidenceTargetResolver,
  EvidenceTypeScriptAdapter,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceDeclaration,
  IEvidenceHost,
  IEvidenceInventory,
  IEvidenceUnit,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestGraph } from "../../internal/EvidenceTestGraph";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Evaluates Prisma as a claim and a reviewed reference.
 *
 * Prisma model and field populations require correct role-specific evidence; a
 * review alone remains separate from coverage.
 *
 * 1. Build Prisma claim and reference inventories.
 * 2. Evaluate matching, missing, and review-only target resolutions.
 * 3. Verify graph status and diagnostics for each case.
 *
 * @evidence contracts/testing.md#behavioral-verification Evaluates Prisma as a reviewed claim against Markdown and as a reviewed reference for TypeScript, and resolves malformed and missing Prisma targets.
 * @evidence contracts/testing.md#independent-expectations Review fingerprints are computed independently with EvidenceFingerprint before the annotations are written; the expected resolutions are written in the test.
 * @evidence contracts/testing.md#distinguishing-cases Covers model evidence with review, an exclusion with an exclusion review in a ledger file, file-independent prisma: targets, a malformed empty segment and a missing member.
 * @evidence contracts/testing.md#execution-ownership The exported test_prisma_graph is discovered by DynamicExecutor under test/src/features and calls maintained source in-process; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_prisma_graph(): Promise<void> {
  const specification = await new EvidenceMarkdownAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "docs/spec.md",
      dedent`
        ## Pricing {#pricing}

        Persist the price of every sale.

        ## Sellers {#sellers}

        Seller identity belongs to the authentication service.
      `,
    ),
  );
  const pricing = requireUnit(specification, "pricing");
  const sellers = requireUnit(specification, "sellers");
  const pricingFingerprint = EvidenceFingerprint.inspect(
    specification,
    pricing.id,
  ).fingerprint;
  const sellersFingerprint = EvidenceFingerprint.inspect(
    specification,
    sellers.id,
  ).fingerprint;

  // Prisma claims the persisted model and excludes an external responsibility in a ledger.
  const prisma = await new EvidencePrismaAdapter().analyze(
    EvidenceTestSourceSnapshot.combine([
      EvidenceTestSourceSnapshot.create(
        "prisma/schema.prisma",
        dedent`
          datasource db {
            provider = "postgresql"
          }

          /// @evidence docs/spec.md#pricing The model persists the requested price. (satisfied: true)
          /// @evidenceReview docs/spec.md#pricing #${pricingFingerprint} Read the pricing requirement and checked the stored fields.
          model Sale {
            id    String @id
            price Int
          }

          model Seller {
            id String @id
          }
        `,
      ),
      EvidenceTestSourceSnapshot.create(
        "prisma/exclusions.schema",
        dedent`
          /// @evidenceExclude docs/spec.md#sellers Authentication owns seller identity.
          /// @evidenceExcludeReview docs/spec.md#sellers #${sellersFingerprint} Read the ownership boundary and confirmed the exclusion.
        `,
      ),
    ]),
  );
  const sale = requireUnit(prisma, "prisma:Sale");
  const seller = requireUnit(prisma, "prisma:Seller");
  const saleFingerprint = EvidenceFingerprint.inspect(
    prisma,
    sale.id,
  ).fingerprint;
  const sellerFingerprint = EvidenceFingerprint.inspect(
    prisma,
    seller.id,
  ).fingerprint;

  // TypeScript then cites the file-independent Prisma model targets.
  const contract = await new EvidenceTypeScriptAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/contracts.ts",
      dedent`
        /**
         * @evidence prisma:Sale Exposes the persisted sale model. (satisfied: true)
         * @evidenceReview prisma:Sale #${saleFingerprint} Read the model and its stored fields.
         * @evidence prisma:Seller Exposes the persisted seller model. (satisfied: true)
         * @evidenceReview prisma:Seller #${sellerFingerprint} Read the seller identity contract.
         */
        export interface ISaleContract {}
      `,
    ),
  );
  const contractUnit = requireUnit(contract, "ISaleContract");

  const graph = EvidenceGraph.evaluate({
    claims: [
      {
        severity: "error",
        inventory: prisma,
        unitIds: [sale.id, seller.id],
        references: [
          {
            severity: "error",
            inventory: specification,
            unitIds: [pricing.id, sellers.id],
            resolutions: await EvidenceTestGraph.resolveDeclarations(
              prisma,
              specification,
              [pricing.id, sellers.id],
            ),
            reviewResolutions: await EvidenceTestGraph.resolveReviews(
              prisma,
              specification,
              [pricing.id, sellers.id],
            ),
            requireReview: true,
          },
        ],
      },
      {
        severity: "error",
        inventory: contract,
        unitIds: [contractUnit.id],
        references: [
          {
            severity: "error",
            inventory: prisma,
            unitIds: [sale.id, seller.id],
            resolutions: await EvidenceTestGraph.resolveDeclarations(
              contract,
              prisma,
              [sale.id, seller.id],
            ),
            reviewResolutions: await EvidenceTestGraph.resolveReviews(
              contract,
              prisma,
              [sale.id, seller.id],
            ),
            requireReview: true,
          },
        ],
      },
    ],
  });

  TestValidator.equals(
    "cross-artifact Prisma diagnostics",
    graph.diagnostics,
    [],
  );
  TestValidator.predicate(
    "cross-artifact Prisma graph succeeds",
    graph.success,
  );

  // Prisma target syntax and selected-member lookup remain distinct failures.
  const malformedClaim = await new EvidenceTypeScriptAdapter().analyze(
    EvidenceTestSourceSnapshot.create(
      "src/failures.ts",
      dedent`
        /** @evidence prisma:Sale..price Contains an empty member segment. (satisfied: true) */
        export function malformed(): void {}

        /** @evidence prisma:Sale.absent Names no parsed member. (satisfied: true) */
        export function missing(): void {}
      `,
    ),
  );
  const resolver = new EvidenceTargetResolver([prisma]);
  const malformed = requireDeclaration(malformedClaim, "prisma:Sale..price");
  const missing = requireDeclaration(malformedClaim, "prisma:Sale.absent");
  const ids = prisma.units.map((unit) => unit.id);
  TestValidator.equals(
    "malformed Prisma target",
    (
      await resolver.resolve(
        malformed,
        requireHost(malformedClaim, malformed),
        ids,
      )
    ).status,
    "malformed",
  );
  TestValidator.equals(
    "missing Prisma member",
    await resolver.resolve(missing, requireHost(malformedClaim, missing), ids),
    {
      status: "missing-member",
      addresses: [{ file: "prisma:", segments: ["Sale", "absent"] }],
      units: [],
      withdrawals: [],
      diagnostics: [
        {
          code: "target-missing-member",
          severity: "error",
          message:
            "The selected Prisma schema has no public selected address 'prisma:Sale.absent'.",
          repair:
            "Correct the model or member name, or include its symbol kind in this reference.",
          location: missing.location,
          hostId: missing.hostId,
          target: missing.target,
        },
      ],
    },
  );
}

function requireUnit(
  inventory: IEvidenceInventory,
  identity: string,
): IEvidenceUnit {
  const unit = inventory.units.find(
    (candidate) =>
      candidate.id === identity || candidate.identity.at(-1) === identity,
  );
  if (unit === undefined)
    throw new Error(`Missing Prisma graph unit: ${identity}`);
  return unit;
}

function requireDeclaration(
  inventory: IEvidenceInventory,
  target: string,
): IEvidenceDeclaration {
  const declaration = inventory.declarations.find(
    (candidate) => candidate.target === target,
  );
  if (declaration === undefined)
    throw new Error(`Missing Prisma graph declaration: ${target}`);
  return declaration;
}

function requireHost(
  inventory: IEvidenceInventory,
  declaration: IEvidenceDeclaration,
): IEvidenceHost {
  const host = inventory.hosts.find(
    (candidate) => candidate.id === declaration.hostId,
  );
  if (host === undefined)
    throw new Error(`Missing Prisma graph host: ${declaration.hostId}`);
  return host;
}

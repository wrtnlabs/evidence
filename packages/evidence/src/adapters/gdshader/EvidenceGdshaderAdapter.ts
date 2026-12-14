import typia from "typia";

import { EvidenceArrays } from "../../internal/EvidenceArrays";
import { EvidenceInventoryIndex } from "../../internal/EvidenceInventoryIndex";
import { EvidenceUnitSites } from "../../internal/EvidenceUnitSites";
import { EvidenceParser } from "../../parsers/EvidenceParser";
import { EvidenceParserError } from "../../parsers/EvidenceParserError";
import { EvidenceTagParser } from "../../parsers/EvidenceTagParser";
import type { IEvidenceAdapter } from "../../structures/IEvidenceAdapter";
import type { IEvidenceHost } from "../../structures/IEvidenceHost";
import type { IEvidenceInventory } from "../../structures/IEvidenceInventory";
import type { IEvidencePublicAddress } from "../../structures/IEvidencePublicAddress";
import type { IEvidenceSourceFile } from "../../structures/IEvidenceSourceFile";
import type { IEvidenceSourceSnapshot } from "../../structures/IEvidenceSourceSnapshot";
import type { IEvidenceTagParseResult } from "../../structures/IEvidenceTagParseResult";
import type { IEvidenceUnit } from "../../structures/IEvidenceUnit";
import { EvidenceGdshaderDocumentation } from "./EvidenceGdshaderDocumentation";
import { EvidenceGdshaderFileScanner } from "./EvidenceGdshaderFileScanner";
import type { IEvidenceGdshaderDeclaration } from "./IEvidenceGdshaderDeclaration";
import type { IEvidenceGdshaderDocumentation } from "./IEvidenceGdshaderDocumentation";
import type { IEvidenceGdshaderFileAnalysis } from "./IEvidenceGdshaderFileAnalysis";

/**
 * Materializes explicit GDShader declarations and their documentation hosts.
 *
 * File scanning extracts top-level structs, struct fields, functions, uniforms,
 * and constants without running the shader preprocessor. Materialization merges
 * overloaded functions of the same name within one file into a single unit,
 * rejects non-function identity conflicts, resolves struct withdrawals, and
 * surfaces unattached tag-bearing comments as unsupported hosts.
 *
 * @evidence contracts/common.md#principled-implementation Scans each `.gdshader`/`.gdshaderinc` file once with the pinned tree-sitter-gdshader grammar, groups same-name function overloads into one unit, rejects duplicate non-function identities, propagates struct withdrawals to fields, and publishes attached and unsupported hosts.
 * @evidence contracts/common.md#clear-and-simple-design The adapter owns snapshot-wide reconciliation and parser lifecycle; per-file syntax belongs to `EvidenceGdshaderFileScanner` and HTML example masking to `EvidenceGdshaderDocumentation`.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Conditional preprocessing, unknown top-level forms, identity conflicts, and parse failures stay incomplete diagnostics instead of shrinking coverage.
 * @evidence contracts/common.md#meaningful-documentation The class comment explains overload merging, withdrawal propagation, and boundaries; all public and private methods are documented.
 * @evidence contracts/performance.md#efficient-algorithms Parses each file once through one parser pool and indexes units and attachments with maps, scaling linearly with declarations.
 * @evidence contracts/performance.md#reuse-equivalent-work One `EvidenceParser` instance is shared across all files in an `analyze` call.
 * @evidence contracts/performance.md#bound-retention-and-release-resources Closes the parser in `finally` and returns node-free serializable inventory data.
 */
export class EvidenceGdshaderAdapter implements IEvidenceAdapter<"gdshader"> {
  /**
   * GDShader discriminator for the pinned declared-source extraction contract.
   *
   * Configuration selects this adapter explicitly for `.gdshader` and
   * `.gdshaderinc` snapshots.
   */
  public get type(): "gdshader" {
    return "gdshader";
  }

  /**
   * Analyzes a validated copy of the GDShader snapshot into a fresh inventory.
   *
   * Units and overload families are materialized before documentation so
   * withdrawals on a struct hide its fields and overloads share one semantic
   * owner.
   *
   * @evidence contracts/common.md#principled-implementation Validates and clones the snapshot, scans all files through one parser, materializes units and overload families, then resolves withdrawals and documentation hosts.
   * @evidence contracts/common.md#clear-and-simple-design Sequences scanning, unit materialization, and documentation materialization helpers cleanly.
   * @evidence contracts/common.md#prohibited-implementation-shortcuts Source, parse, preprocessor, and conflict failures all mark the inventory incomplete with diagnostics.
   * @evidence contracts/common.md#meaningful-documentation Explains validation, overload merging, withdrawal ordering, and parser cleanup.
   * @evidence contracts/performance.md#efficient-algorithms Linear in source size and declaration count.
   * @evidence contracts/performance.md#reuse-equivalent-work Shares one parser pool across every file in the snapshot.
   * @evidence contracts/performance.md#bound-retention-and-release-resources Closes the parser in `finally`; the caller owns the returned inventory snapshot.
   */
  public async analyze(
    snapshot: IEvidenceSourceSnapshot,
  ): Promise<IEvidenceInventory> {
    const input: IEvidenceSourceSnapshot = structuredClone(
      typia.assert(snapshot),
    );
    const inventory: IEvidenceInventory = {
      schemaVersion: 1,
      sources: input.files,
      annotationRanges: [],
      units: [],
      addresses: [],
      hosts: [],
      declarations: [],
      reviews: [],
      diagnostics: input.diagnostics.map((diagnostic) => ({
        code: `source-${diagnostic.code}`,
        severity: "error",
        message: diagnostic.message,
        repair:
          "Restore access to the selected GDShader source before evaluating coverage.",
        location: { file: diagnostic.path },
      })),
      dependencies: input.dependencies,
      complete: input.complete,
    };
    const parser: EvidenceParser = new EvidenceParser();
    try {
      const analyses: IEvidenceGdshaderFileAnalysis[] = await Promise.all(
        input.files.map(
          (
            source: IEvidenceSourceFile,
          ): Promise<IEvidenceGdshaderFileAnalysis> =>
            this.scan(parser, source),
        ),
      );
      for (const analysis of analyses) {
        EvidenceArrays.append(inventory.diagnostics, analysis.diagnostics);
        inventory.complete &&= analysis.complete;
      }
      const published: Map<string, string> = this.materializeUnits(
        inventory,
        analyses,
      );
      this.materializeDocumentation(inventory, analyses, published);
      return new EvidenceInventoryIndex([inventory]).snapshot();
    } finally {
      await parser.close();
    }
  }

  /**
   * Parses and scans one GDShader file, converting parser errors into an
   * incomplete analysis.
   */
  private async scan(
    parser: EvidenceParser,
    source: IEvidenceSourceFile,
  ): Promise<IEvidenceGdshaderFileAnalysis> {
    const file: string = source.addresses[0]?.relative ?? source.physicalPath;
    try {
      return await parser.parse(
        { type: "gdshader", file, content: source.content },
        (session): IEvidenceGdshaderFileAnalysis =>
          new EvidenceGdshaderFileScanner(session, source).scan(),
      );
    } catch (cause: unknown) {
      const parserError: EvidenceParserError | undefined =
        cause instanceof EvidenceParserError ? cause : undefined;
      return {
        source,
        declarations: [],
        documentation: [],
        diagnostics: [
          {
            code: `gdshader-${parserError?.code ?? "parse-failed"}`,
            severity: "error",
            message:
              parserError?.message ??
              `GDShader parsing failed: ${cause instanceof Error ? cause.message : String(cause)}`,
            repair:
              "Ensure grammar and adapter support for the reported GDShader construct before evaluating coverage.",
            location: {
              file: source.physicalPath,
              ...(parserError?.range === undefined
                ? {}
                : { range: parserError.range }),
            },
          },
        ],
        complete: false,
      };
    }
  }

  /**
   * Publishes GDShader declarations as units and file-qualified public
   * addresses.
   *
   * Same-name `function` overloads in one file merge into one unit holding all
   * overload sites. Any repeated non-function identity, or a function colliding
   * with a non-function of the same name, marks the inventory incomplete.
   */
  private materializeUnits(
    inventory: IEvidenceInventory,
    analyses: readonly IEvidenceGdshaderFileAnalysis[],
  ): Map<string, string> {
    const published: Map<string, string> = new Map<string, string>();
    for (const analysis of analyses)
      for (const declaration of analysis.declarations)
        published.set(declaration.id, this.unitId(declaration));

    const units: Map<string, IEvidenceUnit> = new Map<string, IEvidenceUnit>();
    const symbolsByIdentity: Map<string, string> = new Map<string, string>();
    const nonFunctionSeen: Set<string> = new Set<string>();
    const addresses: Set<string> = new Set<string>();

    for (const analysis of analyses)
      for (const declaration of analysis.declarations) {
        const id: string = this.unitId(declaration);
        const identityKey: string = `${analysis.source.physicalPath}:${JSON.stringify(declaration.identity)}`;
        const existingSymbol: string | undefined =
          symbolsByIdentity.get(identityKey);
        if (
          existingSymbol !== undefined &&
          existingSymbol !== declaration.symbol
        )
          this.problem(
            inventory,
            analysis,
            "gdshader-declaration-conflict",
            `GDShader identity '${declaration.identity.join(".")}' is declared with conflicting kinds in this file.`,
            "Use distinct names for GDShader structs, functions, uniforms, and constants.",
          );
        symbolsByIdentity.set(identityKey, declaration.symbol);

        if (declaration.symbol !== "function") {
          if (nonFunctionSeen.has(identityKey))
            this.problem(
              inventory,
              analysis,
              "gdshader-declaration-conflict",
              `GDShader public identity '${declaration.identity.join(".")}' has more than one declaration in this file.`,
              "Declare each GDShader struct, uniform, constant, and field once per scope.",
            );
          nonFunctionSeen.add(identityKey);
        }

        const parentId: string | undefined =
          declaration.ownerDeclarationId === undefined
            ? undefined
            : published.get(declaration.ownerDeclarationId);
        let unit: IEvidenceUnit | undefined = units.get(id);
        if (unit === undefined) {
          unit = {
            id,
            type: "gdshader",
            symbol: declaration.symbol,
            identity: declaration.identity,
            name: declaration.name,
            sites: [structuredClone(declaration.site)],
            withdrawals: [],
            ...(parentId === undefined ? {} : { parentId }),
          };
          units.set(id, unit);
        } else EvidenceUnitSites.append(unit, declaration.site);

        for (const sourceAddress of analysis.source.addresses) {
          const address: IEvidencePublicAddress = {
            unitId: id,
            file: sourceAddress.absolute,
            segments: declaration.address,
          };
          const key: string = JSON.stringify(address);
          if (addresses.has(key)) continue;
          addresses.add(key);
          inventory.addresses.push(address);
        }
      }

    EvidenceArrays.append(inventory.units, units.values());
    return published;
  }

  /**
   * Resolves withdrawals before materializing attached, unsupported, and
   * undocumented hosts.
   */
  private materializeDocumentation(
    inventory: IEvidenceInventory,
    analyses: readonly IEvidenceGdshaderFileAnalysis[],
    published: ReadonlyMap<string, string>,
  ): void {
    const units: Map<string, IEvidenceUnit> = new Map<string, IEvidenceUnit>(
      inventory.units.map((unit: IEvidenceUnit): [string, IEvidenceUnit] => [
        unit.id,
        unit,
      ]),
    );
    for (const analysis of analyses)
      for (const documentation of analysis.documentation) {
        const groups: Map<string, string[]> = this.attachmentGroups(
          documentation,
          published,
        );
        if (groups.size === 0 && !this.hasAnnotation(analysis, documentation))
          continue;
        inventory.annotationRanges.push({
          file: analysis.source.physicalPath,
          range: documentation.range,
        });
        for (const [siteId, unitIds] of groups) {
          const parsed: IEvidenceTagParseResult = this.parse(
            analysis.source,
            documentation,
            this.host(analysis.source, documentation, siteId, unitIds),
          );
          for (const unitId of unitIds) {
            const unit: IEvidenceUnit | undefined = units.get(unitId);
            if (unit !== undefined)
              EvidenceArrays.append(unit.withdrawals, parsed.withdrawals);
          }
        }
      }

    const hidden: Set<string> = new Set<string>();
    for (const unit of inventory.units)
      if (this.withdrawn(unit.id, units, new Set<string>()))
        hidden.add(unit.id);

    for (const analysis of analyses) {
      for (const documentation of analysis.documentation) {
        const publishedGroups: Map<string, string[]> = this.attachmentGroups(
          documentation,
          published,
        );
        const groups: Map<string, string[]> = new Map<string, string[]>();
        for (const [siteId, unitIds] of publishedGroups) {
          const visible: string[] = unitIds.filter(
            (unitId: string): boolean => !hidden.has(unitId),
          );
          if (visible.length !== 0) groups.set(siteId, visible);
        }
        if (
          groups.size === 0 &&
          publishedGroups.size !== 0 &&
          !this.hasClaimAnnotation(analysis, documentation)
        )
          continue;
        if (groups.size === 0) {
          if (!this.hasAnnotation(analysis, documentation)) continue;
          const host: IEvidenceHost = this.host(
            analysis.source,
            documentation,
            undefined,
            [],
          );
          inventory.hosts.push(host);
          const parsed: IEvidenceTagParseResult = this.parse(
            analysis.source,
            documentation,
            host,
          );
          EvidenceArrays.append(inventory.declarations, parsed.declarations);
          EvidenceArrays.append(inventory.reviews, parsed.reviews);
          EvidenceArrays.append(inventory.diagnostics, parsed.diagnostics);
          continue;
        }
        for (const [siteId, unitIds] of groups) {
          const host: IEvidenceHost = this.host(
            analysis.source,
            documentation,
            siteId,
            unitIds,
          );
          inventory.hosts.push(host);
          const parsed: IEvidenceTagParseResult = this.parse(
            analysis.source,
            documentation,
            host,
          );
          EvidenceArrays.append(inventory.declarations, parsed.declarations);
          EvidenceArrays.append(inventory.reviews, parsed.reviews);
          EvidenceArrays.append(inventory.diagnostics, parsed.diagnostics);
        }
      }
      this.materializeUndocumentedHosts(inventory, analysis, published, hidden);
    }
  }

  /**
   * Publishes hosts for visible public declaration sites that have no attached
   * documentation.
   */
  private materializeUndocumentedHosts(
    inventory: IEvidenceInventory,
    analysis: IEvidenceGdshaderFileAnalysis,
    published: ReadonlyMap<string, string>,
    hidden: ReadonlySet<string>,
  ): void {
    const documented: Set<string> = new Set<string>(
      analysis.documentation.flatMap(
        (documentation: IEvidenceGdshaderDocumentation): string[] =>
          documentation.attachments.flatMap((attachment): string[] => {
            const unitId: string | undefined = published.get(
              attachment.declarationId,
            );
            return unitId !== undefined && !hidden.has(unitId)
              ? [attachment.declarationId]
              : [];
          }),
      ),
    );
    const groups: Map<string, IEvidenceGdshaderDeclaration[]> = new Map<
      string,
      IEvidenceGdshaderDeclaration[]
    >();
    for (const declaration of analysis.declarations) {
      const unitId: string | undefined = published.get(declaration.id);
      if (
        unitId === undefined ||
        hidden.has(unitId) ||
        documented.has(declaration.id)
      )
        continue;
      const entries: IEvidenceGdshaderDeclaration[] =
        groups.get(declaration.site.id) ?? [];
      entries.push(declaration);
      groups.set(declaration.site.id, entries);
    }
    const grouped: Iterable<IEvidenceGdshaderDeclaration[]> = groups.values();
    for (const declarations of grouped) {
      const first: IEvidenceGdshaderDeclaration | undefined = declarations[0];
      if (first === undefined) continue;
      const unitIds: string[] = Array.from(
        new Set<string>(
          declarations.flatMap(
            (declaration: IEvidenceGdshaderDeclaration): string[] => {
              const unitId: string | undefined = published.get(declaration.id);
              return unitId === undefined ? [] : [unitId];
            },
          ),
        ),
      );
      inventory.hosts.push({
        id: `${first.site.id}:host`,
        file: analysis.source.physicalPath,
        range: first.site.range,
        origins: analysis.source.addresses.map(
          (address): string => address.absolute,
        ),
        siteId: first.site.id,
        unitIds,
        attachment: "attached",
      });
    }
  }

  /** Groups published unit IDs attached to a documentation carrier by site ID. */
  private attachmentGroups(
    documentation: IEvidenceGdshaderDocumentation,
    published: ReadonlyMap<string, string>,
  ): Map<string, string[]> {
    const groups: Map<string, string[]> = new Map<string, string[]>();
    for (const attachment of documentation.attachments) {
      const unitId: string | undefined = published.get(
        attachment.declarationId,
      );
      if (unitId === undefined) continue;
      const unitIds: string[] = groups.get(attachment.siteId) ?? [];
      if (!unitIds.includes(unitId)) unitIds.push(unitId);
      groups.set(attachment.siteId, unitIds);
    }
    return groups;
  }

  /**
   * Constructs an attached or unsupported host record for one documentation
   * carrier.
   */
  private host(
    source: IEvidenceSourceFile,
    documentation: IEvidenceGdshaderDocumentation,
    siteId: string | undefined,
    unitIds: string[],
  ): IEvidenceHost {
    if (siteId !== undefined && unitIds.length !== 0)
      return {
        id: `${documentation.id}:host:${siteId}`,
        file: source.physicalPath,
        range: documentation.range,
        origins: source.addresses.map((address): string => address.absolute),
        siteId,
        unitIds,
        attachment: "attached",
      };
    return {
      id: `${documentation.id}:host:unsupported`,
      file: source.physicalPath,
      range: documentation.range,
      origins: source.addresses.map((address): string => address.absolute),
      unitIds,
      attachment: "unsupported",
      problem:
        "Move the annotation into /** */ or /// documentation attached to a supported public GDShader declaration.",
    };
  }

  /** Parses Evidence tags from one mapped GDShader documentation carrier. */
  private parse(
    source: IEvidenceSourceFile,
    documentation: IEvidenceGdshaderDocumentation,
    host: IEvidenceHost,
  ): IEvidenceTagParseResult {
    return EvidenceTagParser.parse(
      source.content,
      host,
      EvidenceGdshaderDocumentation.read(source, documentation, host.id),
    );
  }

  /**
   * Checks whether masked documentation text contains any Evidence or
   * withdrawal tag.
   */
  private hasAnnotation(
    analysis: IEvidenceGdshaderFileAnalysis,
    documentation: IEvidenceGdshaderDocumentation,
  ): boolean {
    return this.matchesAnnotation(
      EvidenceGdshaderDocumentation.read(
        analysis.source,
        documentation,
        documentation.id,
      ).text,
      true,
    );
  }

  /**
   * Checks whether masked documentation text contains claim or review tags
   * (excluding withdrawal-only directives).
   */
  private hasClaimAnnotation(
    analysis: IEvidenceGdshaderFileAnalysis,
    documentation: IEvidenceGdshaderDocumentation,
  ): boolean {
    return this.matchesAnnotation(
      EvidenceGdshaderDocumentation.read(
        analysis.source,
        documentation,
        documentation.id,
      ).text,
      false,
    );
  }

  /** Tests line-leading annotation patterns after example masking. */
  private matchesAnnotation(raw: string, withdrawal: boolean): boolean {
    return withdrawal
      ? /(?:^|[\r\n])[ \t]*(?:#{2,4}[ \t]+)?@(evidenceExcludeReview|evidenceReview|evidenceExclude|evidence|link|internal|hidden|ignore)\b/u.test(
          raw,
        )
      : /(?:^|[\r\n])[ \t]*(?:#{2,4}[ \t]+)?@(evidenceExcludeReview|evidenceReview|evidenceExclude|evidence|link)\b/u.test(
          raw,
        );
  }

  /** Follows `parentId` links to propagate withdrawals from structs to fields. */
  private withdrawn(
    id: string,
    units: ReadonlyMap<string, IEvidenceUnit>,
    visited: Set<string>,
  ): boolean {
    if (visited.has(id)) return false;
    visited.add(id);
    const unit: IEvidenceUnit | undefined = units.get(id);
    if (unit === undefined) return false;
    if (unit.withdrawals.length !== 0) return true;
    return unit.parentId === undefined
      ? false
      : this.withdrawn(unit.parentId, units, visited);
  }

  /**
   * Builds a file-scoped canonical unit identifier for one GDShader
   * declaration.
   */
  private unitId(declaration: IEvidenceGdshaderDeclaration): string {
    return `gdshader:${declaration.site.file}:${declaration.symbol}:${JSON.stringify(declaration.identity)}`;
  }

  /** Records a materialization diagnostic and marks the inventory incomplete. */
  private problem(
    inventory: IEvidenceInventory,
    analysis: IEvidenceGdshaderFileAnalysis,
    code: string,
    message: string,
    repair: string,
  ): void {
    inventory.complete = false;
    inventory.diagnostics.push({
      code,
      severity: "error",
      message,
      repair,
      location: { file: analysis.source.physicalPath },
    });
  }
}

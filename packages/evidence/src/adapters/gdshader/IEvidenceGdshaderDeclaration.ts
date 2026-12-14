import type { IEvidenceUnitSite } from "../../structures/IEvidenceUnitSite";
import type { EvidenceProgrammingSymbol } from "../../typings/EvidenceProgrammingSymbol";

/**
 * Represents one explicit GDShader declaration before inventory
 * materialization.
 *
 * File scanning records structs, struct fields, functions, uniforms, and
 * constants with their lexical ownership so materialization can publish units,
 * merge function overloads, and propagate withdrawals without keeping parser
 * nodes alive.
 *
 * @evidence contracts/common.md#principled-implementation Each declaration record captures its symbol, canonical identity, public address segments, physical site, and optional struct owner.
 * @evidence contracts/common.md#clear-and-simple-design The scanner produces declaration records; the adapter materializes units and merges function overload families.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Every field derives directly from parsed GDShader syntax with no project-specific constant or shortcut.
 * @evidence contracts/common.md#meaningful-documentation The interface and all fields explain their role in materialization and overload grouping.
 * @evidenceExclude contracts/performance.md#efficient-algorithms A type declaration chooses no processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work A type declaration computes nothing, so there is no work to share.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources A type declaration acquires and holds no runtime resource.
 */
export interface IEvidenceGdshaderDeclaration {
  /**
   * Identifies this extracted declaration within its file analysis.
   *
   * Documentation attachments and struct fields reference this key before
   * materialization computes canonical unit IDs.
   */
  id: string;

  /**
   * Names the declaration as written in GDShader source.
   *
   * Materialization stores this identifier as the published unit name.
   */
  name: string;

  /**
   * Classifies the declaration with Evidence's shared programming symbol.
   *
   * Structs are `type`, shader entry points and helper functions are
   * `function`, and uniforms, constants, and struct fields are `property`.
   */
  symbol: EvidenceProgrammingSymbol;

  /**
   * Records the canonical lexical path within its file.
   *
   * Top-level declarations use `[name]`; struct fields use `[structName,
   * fieldName]`.
   */
  identity: string[];

  /**
   * Lists file-qualified public accessor segments for this declaration.
   *
   * Materialization projects these segments onto every public address of the
   * source file.
   */
  address: string[];

  /**
   * Preserves the physical declaration site and fingerprint text.
   *
   * Overloaded functions append each overload's site onto their shared unit.
   */
  site: IEvidenceUnitSite;

  /**
   * Identifies the enclosing `struct` declaration when this record is a struct
   * field.
   *
   * Materialization maps this key to `parentId` so coverage and withdrawals
   * propagate from a struct to its fields.
   */
  ownerDeclarationId?: string;
}

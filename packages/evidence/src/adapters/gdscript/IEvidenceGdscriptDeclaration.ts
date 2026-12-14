import type { IEvidenceUnitSite } from "../../structures/IEvidenceUnitSite";
import type { EvidenceProgrammingSymbol } from "../../typings/EvidenceProgrammingSymbol";

/**
 * Represents one explicit GDScript declaration before inventory
 * materialization.
 *
 * File scanning records each class, enum, function, variable, constant, and
 * signal with its lexical ownership so materialization can publish units and
 * propagate withdrawals without keeping parser nodes alive.
 *
 * @evidence contracts/common.md#principled-implementation Each extracted declaration carries its symbol, canonical lexical identity, public address, physical site, visibility, and optional lexical owner.
 * @evidence contracts/common.md#clear-and-simple-design The scanner produces declaration records; the adapter materializes them into units and addresses.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Every field comes directly from parsed GDScript syntax with no project-specific constant or shortcut.
 * @evidence contracts/common.md#meaningful-documentation The interface and every field explain their role in ownership and publication.
 * @evidenceExclude contracts/performance.md#efficient-algorithms A type declaration chooses no processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work A type declaration computes nothing, so there is no work to share.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources A type declaration acquires and holds no runtime resource.
 */
export interface IEvidenceGdscriptDeclaration {
  /**
   * Identifies this extracted declaration within its file analysis.
   *
   * Documentation attachments and child declarations reference this key before
   * unit materialization assigns canonical unit identities.
   */
  id: string;

  /**
   * Names the declaration as written in its defining GDScript scope.
   *
   * Unit materialization stores this identifier as the unit's display name.
   */
  name: string;

  /**
   * Classifies the declaration under Evidence's shared programming symbol set.
   *
   * Script classes, inner classes, and named enums are `type`, functions are
   * `function`, and variables, constants, signals, and enumerators are
   * `property`.
   */
  symbol: EvidenceProgrammingSymbol;

  /**
   * Records the declaration's canonical lexical path within its file.
   *
   * Top-level declarations are rooted under `class_name` when present, or
   * directly at the file level otherwise.
   */
  identity: string[];

  /**
   * Lists the file-qualified public accessor segments for this declaration.
   *
   * Materialization projects these segments onto every public address of the
   * declaring source file.
   */
  address: string[];

  /**
   * Preserves the declaration's physical source site and fingerprint text.
   *
   * The range includes attached leading GDScript annotations so annotation
   * changes invalidate review fingerprints.
   */
  site: IEvidenceUnitSite;

  /**
   * Indicates whether the declaration belongs to the non-underscore public
   * surface.
   *
   * Underscore-prefixed declarations and their descendants stay unpublished so
   * private helpers and engine lifecycle callbacks do not create obligations.
   */
  public: boolean;

  /**
   * Identifies the lexically enclosing declaration when this record is a
   * member.
   *
   * Materialization maps this key to `parentId` so coverage and withdrawals
   * propagate from classes and enums to their members.
   */
  ownerDeclarationId?: string;
}

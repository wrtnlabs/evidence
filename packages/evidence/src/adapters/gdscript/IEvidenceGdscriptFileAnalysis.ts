import type { IEvidenceDiagnostic } from "../../structures/IEvidenceDiagnostic";
import type { IEvidenceSourceFile } from "../../structures/IEvidenceSourceFile";
import type { IEvidenceGdscriptDeclaration } from "./IEvidenceGdscriptDeclaration";
import type { IEvidenceGdscriptDocumentation } from "./IEvidenceGdscriptDocumentation";

/**
 * Holds the node-free GDScript extraction produced for one source file.
 *
 * All parser nodes are copied into serializable declaration, documentation, and
 * diagnostic records before the parse session closes.
 *
 * @evidence contracts/common.md#principled-implementation A node-free analysis carries the source snapshot, extracted declarations, documentation carriers, diagnostics, and completeness flag.
 * @evidence contracts/common.md#clear-and-simple-design The scanner produces this record and the adapter reconciles it into the shared inventory.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Every field reflects parsed file facts without retaining borrowed parser state.
 * @evidence contracts/common.md#meaningful-documentation The interface and each field explain their role across the scan-to-materialize boundary.
 * @evidenceExclude contracts/performance.md#efficient-algorithms A type declaration chooses no processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work A type declaration computes nothing, so there is no work to share.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources A type declaration acquires and holds no runtime resource.
 */
export interface IEvidenceGdscriptFileAnalysis {
  /**
   * Retains the captured source file that produced this extraction.
   *
   * Materialization uses its physical path and addresses for units, hosts, and
   * diagnostics.
   */
  source: IEvidenceSourceFile;

  /**
   * Lists declarations extracted from the file before publication filtering.
   *
   * Retaining non-public declarations preserves lexical ownership boundaries
   * during scanning.
   */
  declarations: IEvidenceGdscriptDeclaration[];

  /**
   * Lists classified `##` documentation runs and tagged unsupported `#`
   * carriers.
   *
   * Materialization parses these after public units are established.
   */
  documentation: IEvidenceGdscriptDocumentation[];

  /**
   * Records surface-affecting extraction problems found in this file.
   *
   * Any diagnostic here marks the inventory incomplete instead of certifying a
   * partial population.
   */
  diagnostics: IEvidenceDiagnostic[];

  /**
   * Indicates whether every top-level and class-level form in the file was
   * classified.
   *
   * False propagates to the inventory so unsupported forms never shrink
   * coverage silently.
   */
  complete: boolean;
}

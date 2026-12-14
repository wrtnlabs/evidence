import type { IEvidenceDiagnostic } from "../../structures/IEvidenceDiagnostic";
import type { IEvidenceSourceFile } from "../../structures/IEvidenceSourceFile";
import type { IEvidenceGdshaderDeclaration } from "./IEvidenceGdshaderDeclaration";
import type { IEvidenceGdshaderDocumentation } from "./IEvidenceGdshaderDocumentation";

/**
 * Holds the node-free GDShader extraction produced for one source file.
 *
 * All parser coordinates and identifiers are copied into serializable records
 * before the parse session closes.
 *
 * @evidence contracts/common.md#principled-implementation A node-free analysis carries the source snapshot, extracted declarations, documentation carriers, diagnostics, and completeness flag.
 * @evidence contracts/common.md#clear-and-simple-design The scanner produces this record and the adapter reconciles it into the shared inventory.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Every field reflects parsed file facts without retaining borrowed parser state.
 * @evidence contracts/common.md#meaningful-documentation The interface and each field explain their role across the scan-to-materialize boundary.
 * @evidenceExclude contracts/performance.md#efficient-algorithms A type declaration chooses no processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work A type declaration computes nothing, so there is no work to share.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources A type declaration acquires and holds no runtime resource.
 */
export interface IEvidenceGdshaderFileAnalysis {
  /**
   * Retains the captured source file that produced this extraction.
   *
   * Materialization uses its physical path and addresses for units, hosts, and
   * diagnostics.
   */
  source: IEvidenceSourceFile;

  /**
   * Lists public GDShader declarations extracted from this file.
   *
   * Materialization turns these into units, merging same-name function
   * overloads and rejecting non-function conflicts.
   */
  declarations: IEvidenceGdshaderDeclaration[];

  /**
   * Lists classified documentation and tagged unsupported comment carriers.
   *
   * Materialization parses these after units and overload families are
   * established.
   */
  documentation: IEvidenceGdshaderDocumentation[];

  /**
   * Records surface-affecting extraction problems found in this file.
   *
   * Any diagnostic here marks the inventory incomplete instead of certifying a
   * partial population.
   */
  diagnostics: IEvidenceDiagnostic[];

  /**
   * Indicates whether every top-level form in the file was classified.
   *
   * False propagates to the inventory so conditional preprocessing or unknown
   * declarations never reduce coverage silently.
   */
  complete: boolean;
}

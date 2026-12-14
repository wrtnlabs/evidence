import type { IEvidenceCommentSyntax } from "../../structures/IEvidenceCommentSyntax";
import type { IEvidenceSourceRange } from "../../structures/IEvidenceSourceRange";
import type { IEvidenceGdscriptDocumentationAttachment } from "./IEvidenceGdscriptDocumentationAttachment";

/**
 * Represents a GDScript `##` documentation carrier or an unsupported tagged `#`
 * carrier.
 *
 * The scanner retains every candidate carrier with its original UTF-16 range
 * and delimiter rules until materialization resolves published units and
 * withdrawals.
 *
 * @evidence contracts/common.md#principled-implementation A carrier preserves the source span, delimiter syntax, and declaration attachments so tag parsing and fingerprint exclusion keep exact coordinates.
 * @evidence contracts/common.md#clear-and-simple-design The scanner collects carriers; the adapter reads and parses them after unit publication.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Fields hold only parsed span, syntax, and attachment data.
 * @evidence contracts/common.md#meaningful-documentation The interface and every field state their role in host materialization and fingerprinting.
 * @evidenceExclude contracts/performance.md#efficient-algorithms A type declaration chooses no processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work A type declaration computes nothing, so there is no work to share.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources A type declaration acquires and holds no runtime resource.
 */
export interface IEvidenceGdscriptDocumentation {
  /**
   * Identifies this physical documentation carrier within its file analysis.
   *
   * Materialization derives host IDs from this key.
   */
  id: string;

  /**
   * Locates the half-open UTF-16 span of the comment run in the original
   * source.
   *
   * Fingerprinting excludes this range from the attached declaration content.
   */
  range: IEvidenceSourceRange;

  /**
   * Describes the comment delimiter and withdrawal rules for reading this
   * carrier.
   *
   * `##` doc comments allow withdrawals; ordinary `#` carriers only surface
   * unsupported annotations.
   */
  syntax: IEvidenceCommentSyntax;

  /**
   * Lists declaration sites directly attached to this documentation carrier.
   *
   * Unattached tag-bearing carriers remain empty so the adapter creates an
   * unsupported diagnostic host.
   */
  attachments: IEvidenceGdscriptDocumentationAttachment[];
}

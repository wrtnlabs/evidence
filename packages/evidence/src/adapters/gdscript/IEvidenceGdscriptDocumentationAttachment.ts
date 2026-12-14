/**
 * Connects one GDScript documentation carrier to an attached declaration site.
 *
 * Separating the attachment record lets one contiguous `##` comment run attach
 * to its target declaration while preserving the physical site identity used
 * when creating hosts.
 *
 * @evidence contracts/common.md#principled-implementation An attachment binds a documentation carrier to one extracted declaration key and its physical site key.
 * @evidence contracts/common.md#clear-and-simple-design The scanner creates attachment records; the adapter filters them to published units.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Only parsed declaration and site keys are stored.
 * @evidence contracts/common.md#meaningful-documentation The interface and both fields state their exact keys and ownership.
 * @evidenceExclude contracts/performance.md#efficient-algorithms A type declaration chooses no processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work A type declaration computes nothing, so there is no work to share.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources A type declaration acquires and holds no runtime resource.
 */
export interface IEvidenceGdscriptDocumentationAttachment {
  /**
   * Identifies the extracted GDScript declaration that owns the documentation.
   *
   * Materialization maps this key to a published unit ID before creating a
   * host.
   */
  declarationId: string;

  /**
   * Identifies the physical declaration site associated with the carrier.
   *
   * Hosts group attachments by site so one site does not publish duplicate
   * hosts.
   */
  siteId: string;
}

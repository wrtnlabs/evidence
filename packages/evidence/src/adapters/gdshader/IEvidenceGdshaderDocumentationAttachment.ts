/**
 * Connects one GDShader documentation carrier to an attached declaration site.
 *
 * Separating attachments lets one comment above a comma-separated `const` or
 * struct field declaration attach to every declarator sharing that physical
 * site.
 *
 * @evidence contracts/common.md#principled-implementation An attachment binds a documentation carrier to one extracted declaration key and its physical site key.
 * @evidence contracts/common.md#clear-and-simple-design The scanner produces attachments; the adapter resolves them to published units.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Only parsed declaration and site keys are stored.
 * @evidence contracts/common.md#meaningful-documentation The interface and both fields state their keys and grouping behavior.
 * @evidenceExclude contracts/performance.md#efficient-algorithms A type declaration chooses no processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work A type declaration computes nothing, so there is no work to share.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources A type declaration acquires and holds no runtime resource.
 */
export interface IEvidenceGdshaderDocumentationAttachment {
  /**
   * Identifies the extracted GDShader declaration that owns the documentation.
   *
   * Materialization resolves this key to the published unit ID.
   */
  declarationId: string;

  /**
   * Identifies the physical declaration site associated with this carrier.
   *
   * Hosts group by site so multi-declarator statements emit one shared host.
   */
  siteId: string;
}

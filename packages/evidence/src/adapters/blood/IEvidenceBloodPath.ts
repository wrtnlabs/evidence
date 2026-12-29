import type { IEvidenceUnit } from "../../structures/IEvidenceUnit";

/**
 * Indexes one segment of a file-local Blood declaration path.
 *
 * A forward reference can create an intermediate path before a declaration
 * supplies its visibility, withdrawals or public identity.
 *
 * @evidence contracts/common.md#principled-implementation One edge per identifier keeps segment boundaries intact even for trait labels containing dots.
 * @evidence contracts/common.md#clear-and-simple-design Both directions belong to one index so a member can find its owner after the file has been scanned.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts A missing declaration and a private declaration remain distinct states.
 * @evidence contracts/common.md#meaningful-documentation The fields explain the root, intermediate paths and private ownership.
 * @evidenceExclude contracts/performance.md#efficient-algorithms This interface declares the index shape without building or traversing it.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work This interface performs no computation.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources The file scanner owns the index lifetime.
 */
export interface IEvidenceBloodPath {
  /** Exact child labels, including synthetic implementation scopes. */
  children: Map<string, IEvidenceBloodPath>;

  /** The file root alone has no parent. */
  parent?: IEvidenceBloodPath;

  /** A private declaration hides qualified descendants even if it occurs later. */
  private?: boolean;

  /** Intermediate segments need no declaration or obligation of their own. */
  unit?: IEvidenceUnit;
}

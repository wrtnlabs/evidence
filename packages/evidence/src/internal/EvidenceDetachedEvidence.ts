import path from "node:path";

import { EvidenceSourcePath } from "./EvidenceSourcePath";
import { EvidenceRootedTarget } from "./EvidenceRootedTarget";
import { EvidenceAnalysisIndexes } from "./EvidenceAnalysisIndexes";
import type { EvidenceTargetResolverIndex } from "./EvidenceTargetResolverIndex";
import { EvidenceFileTarget } from "../targets/EvidenceFileTarget";
import type { IEvidenceClaim } from "../structures/IEvidenceClaim";
import type { IEvidenceDeclaration } from "../structures/IEvidenceDeclaration";
import type { IEvidenceDetachedHostBinding } from "../structures/IEvidenceDetachedHostBinding";
import type { IEvidenceDiagnostic } from "../structures/IEvidenceDiagnostic";
import type { IEvidenceHost } from "../structures/IEvidenceHost";
import type { IEvidenceInventory } from "../structures/IEvidenceInventory";
import type { IEvidenceReview } from "../structures/IEvidenceReview";
import type { IEvidenceSourceLocation } from "../structures/IEvidenceSourceLocation";
import type { IEvidenceTargetResolution } from "../structures/IEvidenceTargetResolution";
import type { IEvidenceTargetStatement } from "../structures/IEvidenceTargetStatement";
import type { IEvidenceUnit } from "../structures/IEvidenceUnit";
import type { EvidenceTargetResolutionStatus } from "../typings/EvidenceTargetResolutionStatus";
import type { IEvidenceDetachedSelection } from "./IEvidenceDetachedSelection";
import type { IEvidenceDetachedOwner } from "./IEvidenceDetachedOwner";

/**
 * Binds separate Markdown evidence sections to selected claim declarations.
 *
 * Markdown extraction retains its normal physical units and hosts. This
 * preparation resolves each H1 as an address of the original claim and records
 * how statements beneath it contribute to that claim without changing either
 * adapter's declaration ownership.
 *
 * @evidence contracts/common.md#principled-implementation H1 owners resolve through the claim's address resolver, and their annotation hosts receive separate semantic bindings while their original Markdown sites remain intact.
 * @evidence contracts/common.md#clear-and-simple-design The namespace owns detached owner binding only; adapters parse source and the graph evaluates obligations.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Invalid or absent owners mark the inventory incomplete instead of granting evidence to a guessed unit.
 * @evidence contracts/common.md#meaningful-documentation The comment describes physical and semantic ownership and the failure rule.
 * @evidenceExclude contracts/performance.md#efficient-algorithms The namespace only groups functions with their own costs.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work It retains no result between checks.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources It owns no persistent resource.
 */
export namespace EvidenceDetachedEvidence {
  /**
   * Resolves H1 addresses and selects the statements of one Markdown inventory
   * that belong to one original claim.
   *
   * Programming H1 paths can use the claim root or config directory. Distinct
   * matches are ambiguous. Acknowledgements, exclusions and both review kinds
   * bind alike; the graph then applies the same policies it applies to native
   * statements. The source inventory is not edited. Errors stay with the
   * detached source location and make its result incomplete, so graph
   * evaluation cannot pass over a partial or misbound set of statements.
   *
   * @evidence contracts/common.md#principled-implementation Every H1 is resolved against selected original units, and every detached acknowledgement, exclusion or review follows its actual Markdown ancestor to that resolved owner.
   * @evidence contracts/common.md#clear-and-simple-design One pass builds owner and host maps; target lookup stays in EvidenceTargetResolver.
   * @evidence contracts/common.md#prohibited-implementation-shortcuts Missing, ambiguous, unselected and unsupported owners are diagnosed instead of mapped by short name or file basename.
   * @evidence contracts/common.md#meaningful-documentation The comment explains input ownership, output, and incomplete failures.
   * @evidence contracts/performance.md#efficient-algorithms Maps and statement binding are linear in Markdown units, hosts and statements; each H1 additionally uses the indexed target resolver.
   * @evidence contracts/performance.md#reuse-equivalent-work The resolver and unit/host maps are built once for every H1 and statement in this claim.
   * @evidence contracts/performance.md#bound-retention-and-release-resources Maps are local to this call; the returned inventory and bindings are owned by the caller.
   */
  export async function bind(
    configFile: string,
    claim: IEvidenceClaim,
    source: IEvidenceInventory,
    selectedIds: string[],
    detached: IEvidenceInventory,
  ): Promise<IEvidenceDetachedSelection> {
    const inventory: IEvidenceInventory = {
      ...detached,
      diagnostics: [...detached.diagnostics],
    };
    const bindings: IEvidenceDetachedHostBinding[] = [];
    const owners: IEvidenceDetachedOwner[] = [];
    const units: Map<string, IEvidenceUnit> = new Map<string, IEvidenceUnit>(
      inventory.units.map((unit: IEvidenceUnit): [string, IEvidenceUnit] => [
        unit.id,
        unit,
      ]),
    );
    const hosts: Map<string, IEvidenceHost> = new Map<string, IEvidenceHost>(
      inventory.hosts.map((host: IEvidenceHost): [string, IEvidenceHost] => [
        host.id,
        host,
      ]),
    );
    const ownerIds: Map<string, string> = new Map<string, string>();
    const boundHosts: Set<string> = new Set<string>();
    const selected: Set<string> = new Set<string>(selectedIds);
    const resolver: EvidenceTargetResolverIndex =
      new EvidenceAnalysisIndexes().resolver(source, claim.type);
    if (inventory.sources.length === 0 && inventory.complete) {
      problem(
        inventory,
        "evidence-files-empty",
        "evidenceFiles selected no Markdown files.",
        "Correct the patterns or add a matching evidence document.",
      );
    }
    const sourcePaths: Set<string> = new Set<string>(
      source.sources.map((file): string =>
        EvidenceFileTarget.normalize(file.physicalPath),
      ),
    );
    const rootPaths: Map<string, string> = new Map<string, string>();
    if (EvidenceRootedTarget.is(claim.type))
      for (const file of source.sources)
        for (const address of file.addresses) {
          const absolute: string = EvidenceFileTarget.normalize(
            address.absolute,
          );
          if (address.selected !== false && !rootPaths.has(absolute))
            rootPaths.set(absolute, address.relative);
        }
    // File targets resolve from the parent of each origin. Keep both bases
    // so the resolver can reject distinct owners instead of choosing one.
    const origins: string[] = [configFile];
    if (claim.root !== undefined && !EvidenceRootedTarget.is(claim.type))
      origins.push(
        path.join(
          EvidenceSourcePath.root(configFile, claim.root),
          path.basename(configFile),
        ),
      );
    const ownedFiles: Set<string> = new Set<string>(
      inventory.units
        .filter((unit): boolean => unit.symbol === "h1")
        .flatMap((unit): string[] =>
          unit.sites.map((site): string =>
            EvidenceFileTarget.normalize(site.file),
          ),
        ),
    );
    for (const file of inventory.sources) {
      if (sourcePaths.has(EvidenceFileTarget.normalize(file.physicalPath)))
        problem(
          inventory,
          "evidence-files-overlap",
          "An evidenceFiles document is also a claim source file.",
          "Keep detached evidence in a separate Markdown file.",
          { file: file.physicalPath },
        );
      if (!ownedFiles.has(EvidenceFileTarget.normalize(file.physicalPath)))
        problem(
          inventory,
          "evidence-files-missing-owner",
          "A detached evidence document has no H1 claim owner.",
          "Add an H1 with the file-qualified address of a selected claim unit.",
          { file: file.physicalPath },
        );
    }
    for (const unit of inventory.units) {
      if (unit.symbol !== "h1") continue;
      const site = unit.sites[0];
      if (site === undefined) continue;
      const location: IEvidenceSourceLocation = {
        file: site.file,
        range: site.range,
      };
      const ownerHost: IEvidenceHost = {
        id: unit.id,
        file: configFile,
        range: site.range,
        origins,
        unitIds: [],
        attachment: "attached",
      };
      const statement: IEvidenceTargetStatement = {
        hostId: unit.id,
        target: ownerTarget(configFile, claim, rootPaths, unit.name),
        location,
      };
      const result: IEvidenceTargetResolution = await resolver.resolve(
        statement,
        ownerHost,
        selectedIds,
      );
      const owner: IEvidenceUnit | undefined = result.units[0];
      const isSelected: boolean =
        result.status === "resolved" &&
        result.units.length === 1 &&
        owner !== undefined &&
        selected.has(owner.id);
      // A resolved but unselected owner uses the native vocabulary: an
      // address-only scope such as a namespace hosts no evidence, and any other
      // unit lies outside the claim's symbol selection.
      const status: EvidenceTargetResolutionStatus =
        result.status !== "resolved" || isSelected || owner === undefined
          ? result.status
          : owner.symbol === "scope"
            ? "unsupported-host"
            : "out-of-population";
      owners.push({
        key: JSON.stringify([location.file, site.range.start.offset]),
        target: unit.name,
        location,
        status,
        ...(isSelected && owner !== undefined ? { unitId: owner.id } : {}),
      });
      if (isSelected && owner !== undefined) ownerIds.set(unit.id, owner.id);
    }
    function bindHost(hostId: string): boolean {
      const host: IEvidenceHost | undefined = hosts.get(hostId);
      const unit: IEvidenceUnit | undefined =
        host === undefined ? undefined : units.get(host.unitIds[0] ?? "");
      let ancestor: IEvidenceUnit | undefined = unit;
      while (ancestor !== undefined && ancestor.symbol !== "h1")
        ancestor = units.get(ancestor.parentId ?? "");
      if (ancestor === undefined || host?.attachment !== "attached") {
        problem(
          inventory,
          "evidence-files-unowned-statement",
          "Detached evidence has no valid enclosing H1 claim owner.",
          "Place the annotation beneath an H1 naming a selected claim unit.",
          {
            file: host?.file ?? configFile,
            ...(host === undefined ? {} : { range: host.range }),
          },
        );
        return false;
      }
      const owner: string | undefined = ownerIds.get(ancestor.id);
      if (owner === undefined) return false;
      if (!boundHosts.has(hostId)) {
        bindings.push({ hostId, unitId: owner });
        boundHosts.add(hostId);
      }
      return true;
    }
    // Every statement kind binds through the same ancestor rule, so exclusions
    // and their reviews meet the same graph policies as native ones.
    inventory.declarations = inventory.declarations.filter(
      (declaration: IEvidenceDeclaration): boolean =>
        bindHost(declaration.hostId),
    );
    inventory.reviews = inventory.reviews.filter(
      (review: IEvidenceReview): boolean => bindHost(review.hostId),
    );
    return { inventory, bindings, owners };
  }
}

/**
 * Converts a config-relative H1 path to a rooted claim's root spelling.
 *
 * Markdown, CSV, and TSV claims address units from their root, while H1 owners
 * are written relative to the configuration file. Either rooted reading may
 * name the selected file, because its path may contain `#`. The whole reading
 * is tried first; its root spelling still ends in the segment, so resolution
 * also sees the segment reading and reports a file-and-segment collision.
 */
function ownerTarget(
  configFile: string,
  claim: IEvidenceClaim,
  rootPaths: ReadonlyMap<string, string>,
  target: string,
): string {
  if (!EvidenceRootedTarget.is(claim.type)) return target;
  for (const reading of EvidenceRootedTarget.readings(claim.type, target)) {
    const absolute: string = EvidenceFileTarget.normalize(
      path.resolve(path.dirname(configFile), reading.file),
    );
    const relative: string | undefined = rootPaths.get(absolute);
    const segment: string | undefined = reading.segments[0];
    if (relative !== undefined)
      return relative + (segment === undefined ? "" : `#${segment}`);
  }
  return target;
}

/** Records a detached input failure without shrinking coverage. */
function problem(
  inventory: IEvidenceInventory,
  code: string,
  message: string,
  repair: string,
  location?: IEvidenceSourceLocation,
): void {
  const diagnostic: IEvidenceDiagnostic = {
    code,
    severity: "error",
    message,
    repair,
    ...(location === undefined ? {} : { location }),
  };
  inventory.diagnostics.push(diagnostic);
  inventory.complete = false;
}

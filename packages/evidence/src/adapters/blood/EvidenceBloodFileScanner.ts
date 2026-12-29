import type { IEvidenceBloodPath } from "./IEvidenceBloodPath";
import type { Node as BloodNode } from "web-tree-sitter";
import { EvidenceArrays } from "../../internal/EvidenceArrays";
import { EvidenceSourceText } from "../../internal/EvidenceSourceText";
import { EvidenceDocumentation } from "../../parsers/EvidenceDocumentation";
import { EvidenceDocumentationExamples } from "../../parsers/EvidenceDocumentationExamples";
import type { EvidenceParseSession } from "../../parsers/EvidenceParseSession";
import { EvidenceTagParser } from "../../parsers/EvidenceTagParser";
import type { IEvidenceDocumentation } from "../../structures/IEvidenceDocumentation";
import type { IEvidenceHost } from "../../structures/IEvidenceHost";
import type { IEvidenceInventory } from "../../structures/IEvidenceInventory";
import type { IEvidenceSourceAddress } from "../../structures/IEvidenceSourceAddress";
import type { IEvidenceSourceFile } from "../../structures/IEvidenceSourceFile";
import type { IEvidenceSourceRange } from "../../structures/IEvidenceSourceRange";
import type { IEvidenceTagParseResult } from "../../structures/IEvidenceTagParseResult";
import type { IEvidenceUnit } from "../../structures/IEvidenceUnit";
import type { IEvidenceUnitSite } from "../../structures/IEvidenceUnitSite";
import type { EvidenceProgrammingSymbol } from "../../typings/EvidenceProgrammingSymbol";

/**
 * Resolves Blood declarations within a single parsed file.
 *
 * Names are public unless marked priv. A namespace resets the current path.
 * Resolve dotted members after indexing the file so their owners may come
 * later. Only adjacent /// runs can supply documentation.
 *
 * @evidence contracts/common.md#principled-implementation Uses grammar fields for declared names, visibility and owners. The second pass resolves qualified parents independently of declaration order.
 * @evidence contracts/common.md#clear-and-simple-design One scanner owns the file's syntax nodes, name lookup and documentation boundaries within a parse session.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts A duplicate or unreadable declaration makes the inventory incomplete. Neither comments nor string contents determine the public surface.
 * @evidence contracts/common.md#meaningful-documentation Explains visibility, namespace changes, forward ownership and comment attachment.
 * @evidence contracts/performance.md#efficient-algorithms Indexes declaration paths and documentation positions once. Traversal costs include the syntax tree, comment bytes, address lengths and parent depth.
 * @evidence contracts/performance.md#reuse-equivalent-work The file index serves parent resolution and host publication. Parsed documentation supplies both withdrawals and statements.
 * @evidence contracts/performance.md#bound-retention-and-release-resources Maps hold at most the file's declarations and comments until the parse callback returns. Only source ranges and inventory data escape.
 */
export class EvidenceBloodFileScanner {
  private readonly root: IEvidenceBloodPath = { children: new Map() };
  private readonly units: Map<IEvidenceUnit, IEvidenceBloodPath> = new Map();
  private readonly owners: Map<
    number,
    readonly [IEvidenceUnit, IEvidenceUnitSite]
  > = new Map();
  private readonly text: EvidenceSourceText;

  /** Borrows the live tree and appends plain records to the caller's inventory. */
  public constructor(
    private readonly session: EvidenceParseSession,
    private readonly source: IEvidenceSourceFile,
    private readonly inventory: IEvidenceInventory,
  ) {
    this.text = EvidenceSourceText.of(source.content);
  }

  /**
   * Publishes declarations after resolving file-local visibility.
   *
   * A dotted function may precede its owner. A later namespace directive can
   * also withdraw earlier declarations, so documentation is collected before
   * publishing any eligible hosts.
   *
   * @evidence contracts/common.md#principled-implementation Indexes qualified names from grammar fields before resolving the nearest declared parent and inherited visibility. This includes owners declared later in the file.
   * @evidence contracts/common.md#clear-and-simple-design Namespace changes affect subsequent items. A separate publication pass uses the completed index and leaves comment attachment to documentation.
   * @evidence contracts/common.md#prohibited-implementation-shortcuts Every file item goes through explicit grammar dispatch. Unsupported forms and conflicting owners prevent certification.
   * @evidence contracts/common.md#meaningful-documentation Explains why both visibility and host publication depend on later declarations.
   * @evidence contracts/performance.md#efficient-algorithms Index and parent walks scale with total qualified path length. One tree search finds even detached comments in local bodies. Each visible unit emits one address per file alias.
   * @evidence contracts/performance.md#reuse-equivalent-work The same per-file path nodes resolve parents, privacy and withdrawals. Each parse creates a new index from that file's current content.
   * @evidence contracts/performance.md#bound-retention-and-release-resources Path nodes, site mappings and comment results grow with distinct prefixes, declaration sites and documentation in this file. The caller discards the scanner when the parse callback ends.
   */
  public scan(): void {
    let namespace: string[] = [];
    for (const node of this.session.root.namedChildren) {
      if (node.type === "namespace_item") {
        namespace = this.names(node.namedChildren);
        this.declare(node, "scope", namespace);
      } else this.item(node, namespace);
    }
    for (const [unit, path] of this.units) {
      let owner: IEvidenceBloodPath | undefined = path;
      while (owner !== undefined && owner.private !== true) {
        if (owner !== path && owner.unit !== undefined)
          unit.parentId ??= owner.unit.id;
        owner = owner.parent;
      }
      if (owner !== undefined) {
        this.units.delete(unit);
        continue;
      }
      this.inventory.units.push(unit);
      for (const address of this.source.addresses)
        this.inventory.addresses.push({
          unitId: unit.id,
          file: address.absolute,
          segments: unit.identity,
        });
    }
    this.documentation();
  }

  /**
   * Visits declaration children only, keeping expressions and test bodies
   * opaque.
   */
  private item(node: BloodNode, prefix: string[]): void {
    let symbol: EvidenceProgrammingSymbol | "scope";
    switch (node.type) {
      case "struct_item":
      case "enum_item":
      case "type_item":
      case "trait_item":
      case "service_item":
      case "layer_item":
      case "bundle_item":
        symbol = "type";
        break;
      case "fn_item":
        symbol = "function";
        break;
      case "field":
      case "variant":
      case "const_item":
        symbol = "property";
        break;
      case "impl_item":
        symbol = "scope";
        break;
      case "line_comment":
      case "doc_comment":
      case "shebang":
      case "manifest_item":
      case "test_item":
        return;
      default:
        this.problem(
          node,
          "declaration-form",
          `Unsupported Blood declaration '${node.type}'.`,
        );
        return;
    }
    const children: BloodNode[] = node.namedChildren;
    const restricted: boolean = children.some(
      (child: BloodNode): boolean =>
        child.type === "visibility" && child.text === "priv",
    );
    // An opaque private implementation contributes no public members.
    if (restricted && node.type === "impl_item") return;
    const names: string[] =
      node.type === "impl_item"
        ? this.implementation(node)
        : this.names(node.childrenForFieldName("name"));
    if (names.length === 0) {
      this.problem(
        node,
        "declaration-name",
        "Cannot resolve the declared Blood name or implementation target.",
      );
      return;
    }
    const identity: string[] = [...prefix, ...names];
    if (restricted) {
      const path: IEvidenceBloodPath = this.path(identity);
      if (path.unit !== undefined)
        this.problem(
          node,
          "declaration-conflict",
          "Public and private Blood declarations share a name.",
        );
      path.private = true;
      return;
    }
    this.declare(node, symbol, identity);
    for (const child of children) {
      switch (child.type) {
        case "field":
        case "variant":
        case "fn_item":
        case "const_item":
          this.item(child, identity);
      }
    }
  }

  /** A raw identifier escapes a keyword without adding r# to the declared name. */
  private names(nodes: readonly BloodNode[]): string[] {
    return nodes
      .filter(
        (node: BloodNode): boolean =>
          node.type === "identifier" || node.type === "raw_identifier",
      )
      .map((node: BloodNode): string => node.text.replace(/^r#/u, ""));
  }

  /** Keeps trait members distinct from inherent functions on the same type. */
  private implementation(node: BloodNode): string[] {
    const trait: BloodNode | null = node.childForFieldName("trait");
    const target: BloodNode | null = node.childForFieldName("type");
    if (trait === null || target === null) return [];
    const names: string[] = this.typePath(trait);
    const segments: string[] = this.typePath(target);
    return names.length === 0 || segments.length === 0
      ? []
      : [...segments, `impl ${names.join(".")}`];
  }

  /** Type arguments and spacing do not change a nominal path. */
  private typePath(node: BloodNode): string[] {
    if (node.type === "scalar_type") return [node.text];
    if (node.type !== "type_path") return [];
    return node.namedChildren
      .filter((child: BloodNode): boolean => child.type === "type_segment")
      .flatMap((child: BloodNode): string[] => this.names(child.namedChildren));
  }

  /** Shares prefixes without treating a dot in a trait label as a separator. */
  private path(identity: string[]): IEvidenceBloodPath {
    let current: IEvidenceBloodPath = this.root;
    for (const segment of identity) {
      let child: IEvidenceBloodPath | undefined = current.children.get(segment);
      if (child === undefined) {
        child = { children: new Map(), parent: current };
        current.children.set(segment, child);
      }
      current = child;
    }
    return current;
  }

  /** A namespace may reopen, but two declarations cannot own one address. */
  private declare(
    node: BloodNode,
    symbol: EvidenceProgrammingSymbol | "scope",
    identity: string[],
  ): void {
    const name: string | undefined = identity.at(-1);
    if (name === undefined) {
      this.problem(node, "declaration-name", "Missing Blood namespace name.");
      return;
    }
    const path: IEvidenceBloodPath = this.path(identity);
    if (path.private === true)
      this.problem(
        node,
        "declaration-conflict",
        "Public and private Blood declarations share a name.",
      );
    const range: IEvidenceSourceRange = this.session.range(node);
    const site: IEvidenceUnitSite = {
      id: `blood:${this.source.id}:site:${node.startIndex}`,
      file: this.source.physicalPath,
      range,
      content: [range],
    };
    let unit: IEvidenceUnit | undefined = path.unit;
    if (unit === undefined) {
      unit = {
        id: `blood:${this.source.physicalPath}:${JSON.stringify(identity)}`,
        type: "blood",
        symbol,
        identity,
        name,
        sites: [site],
        withdrawals: [],
      };
      path.unit = unit;
      this.units.set(unit, path);
    } else if (
      symbol === "scope" &&
      unit.symbol === "scope" &&
      node.type === "namespace_item"
    )
      unit.sites.push(site);
    else {
      this.problem(
        node,
        "declaration-conflict",
        `Multiple Blood declarations own '${identity.join(".")}'.`,
      );
      return;
    }
    this.owners.set(node.startIndex, [unit, site]);
  }

  /**
   * Groups adjacent line comments without crossing a blank line or changing
   * syntax.
   */
  private documentation(): void {
    const comments: BloodNode[] = this.session.root.descendantsOfType([
      "doc_comment",
      "line_comment",
    ]);
    const parsed: Map<
      number,
      readonly [IEvidenceHost, IEvidenceTagParseResult]
    > = new Map();
    for (let i: number = 0; i < comments.length; ++i) {
      const first: BloodNode | undefined = comments[i];
      if (first === undefined) continue;
      let last: BloodNode = first;
      const leading: boolean = /^[ \t]*$/u.test(
        this.source.content.slice(
          this.source.content.lastIndexOf("\n", first.startIndex - 1) + 1,
          first.startIndex,
        ),
      );
      if (leading) {
        while (i + 1 < comments.length) {
          const next: BloodNode | undefined = comments[i + 1];
          if (
            next === undefined ||
            next.type !== first.type ||
            this.nextLine(last) !== next.startIndex
          )
            break;
          last = next;
          ++i;
        }
      }
      const range: IEvidenceSourceRange = this.text.range(
        first.startIndex,
        last.endIndex,
      );
      const start: number = this.nextLine(last);
      const owner: readonly [IEvidenceUnit, IEvidenceUnitSite] | undefined =
        leading && first.type === "doc_comment"
          ? this.owners.get(start)
          : undefined;
      if (owner !== undefined && this.units.has(owner[0])) {
        const [unit, site]: readonly [IEvidenceUnit, IEvidenceUnitSite] = owner;
        const host: IEvidenceHost = this.host(range, unit, site);
        const result: IEvidenceTagParseResult = this.parse(host);
        EvidenceArrays.append(unit.withdrawals, result.withdrawals);
        parsed.set(start, [host, result]);
        this.inventory.annotationRanges.push({
          file: this.source.physicalPath,
          range,
        });
      } else if (this.unsupported(range))
        this.inventory.annotationRanges.push({
          file: this.source.physicalPath,
          range,
        });
    }
    // A withdrawal can occur after a qualified member or on a reopened namespace.
    for (const [unit, path] of this.units) {
      const visible: boolean = unit.symbol !== "scope" && !this.withdrawn(path);
      for (const site of unit.sites) {
        const start: number = site.range.start.offset;
        const entry:
          readonly [IEvidenceHost, IEvidenceTagParseResult] | undefined =
          parsed.get(start);
        if (!visible) {
          if (
            entry !== undefined &&
            (entry[1].declarations.length > 0 ||
              entry[1].reviews.length > 0 ||
              entry[1].diagnostics.length > 0)
          )
            this.unsupported(entry[0].range);
          continue;
        }
        this.inventory.hosts.push(
          entry?.[0] ?? this.host(site.range, unit, site),
        );
        const result: IEvidenceTagParseResult | undefined = entry?.[1];
        if (result !== undefined) {
          EvidenceArrays.append(
            this.inventory.declarations,
            result.declarations,
          );
          EvidenceArrays.append(this.inventory.reviews, result.reviews);
          EvidenceArrays.append(this.inventory.diagnostics, result.diagnostics);
        }
      }
    }
  }

  /** Finds the next indented token without crossing blank lines. */
  private nextLine(comment: BloodNode): number {
    const gap: RegExpExecArray | null = /^[ \t]*\r?\n[ \t]*/u.exec(
      this.source.content.slice(comment.endIndex),
    );
    return gap === null ? -1 : comment.endIndex + gap[0].length;
  }

  /** Checks the final withdrawals on all owners, including reopened namespaces. */
  private withdrawn(path: IEvidenceBloodPath): boolean {
    let owner: IEvidenceBloodPath | undefined = path;
    while (owner !== undefined) {
      if (owner.unit !== undefined && owner.unit.withdrawals.length > 0)
        return true;
      owner = owner.parent;
    }
    return false;
  }

  /** Keep ineligible annotations visible without letting them cover a target. */
  private unsupported(range: IEvidenceSourceRange): boolean {
    const host: IEvidenceHost = this.host(range);
    const result: IEvidenceTagParseResult = this.parse(host);
    if (result.diagnostics.length === 0) return false;
    this.inventory.hosts.push(host);
    EvidenceArrays.append(this.inventory.diagnostics, result.diagnostics);
    return true;
  }

  /** Links an eligible host to one site while preserving all file aliases. */
  private host(
    range: IEvidenceSourceRange,
    unit?: IEvidenceUnit,
    site?: IEvidenceUnitSite,
  ): IEvidenceHost {
    return {
      id: `blood:${this.source.id}:host:${range.start.offset}`,
      file: this.source.physicalPath,
      range,
      origins: this.source.addresses.map(
        (address: IEvidenceSourceAddress): string => address.absolute,
      ),
      ...(unit !== undefined && site !== undefined
        ? { attachment: "attached", siteId: site.id, unitIds: [unit.id] }
        : {
            attachment: "unsupported",
            unitIds: [],
            problem:
              "Place the tag in adjacent /// documentation on a public Blood declaration.",
          }),
    };
  }

  /** Preserves original offsets while masking documentation examples. */
  private parse(host: IEvidenceHost): IEvidenceTagParseResult {
    const doc: boolean = this.source.content.startsWith(
      "///",
      host.range.start.offset,
    );
    const prefix: string = doc ? "///" : "//";
    const mapped: IEvidenceDocumentation = EvidenceDocumentation.read(
      this.source.content,
      host.id,
      host.range,
      {
        opening: prefix,
        closing: "",
        linePrefix: prefix,
        tagBoundaries: true,
        allowWithdrawal: doc,
      },
    );
    const characters: string[] = mapped.text.split("");
    EvidenceDocumentationExamples.maskHtml(characters, mapped.text, [
      "pre",
      "code",
    ]);
    return EvidenceTagParser.parse(this.source.content, host, {
      ...mapped,
      text: characters.join(""),
    });
  }

  /** Keeps independent declarations available while blocking certification. */
  private problem(node: BloodNode, code: string, message: string): void {
    this.inventory.complete = false;
    this.inventory.diagnostics.push({
      code: `blood-${code}`,
      message,
      severity: "error",
      repair: "Use distinct, statically named Blood declarations.",
      location: {
        file: this.source.physicalPath,
        range: this.session.range(node),
      },
    });
  }
}

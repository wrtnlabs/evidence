import type { Node as EvidenceNode } from "web-tree-sitter";

import { EvidenceSourceText } from "../../internal/EvidenceSourceText";
import { EvidenceDocumentation } from "../../parsers/EvidenceDocumentation";
import type { EvidenceParseSession } from "../../parsers/EvidenceParseSession";
import type { IEvidenceCommentSyntax } from "../../structures/IEvidenceCommentSyntax";
import type { IEvidenceDiagnostic } from "../../structures/IEvidenceDiagnostic";
import type { IEvidenceSourceFile } from "../../structures/IEvidenceSourceFile";
import type { IEvidenceSourceRange } from "../../structures/IEvidenceSourceRange";
import type { IEvidenceUnitSite } from "../../structures/IEvidenceUnitSite";
import type { EvidenceProgrammingSymbol } from "../../typings/EvidenceProgrammingSymbol";
import type { IEvidenceGdscriptDeclaration } from "./IEvidenceGdscriptDeclaration";
import type { IEvidenceGdscriptDocumentation } from "./IEvidenceGdscriptDocumentation";
import type { IEvidenceGdscriptFileAnalysis } from "./IEvidenceGdscriptFileAnalysis";

const DOC_SYNTAX: IEvidenceCommentSyntax = {
  opening: "##",
  closing: "",
  linePrefix: "##",
  tagBoundaries: true,
  allowWithdrawal: true,
};

const LINE_SYNTAX: IEvidenceCommentSyntax = {
  opening: "#",
  closing: "",
  linePrefix: "#",
  tagBoundaries: true,
  allowWithdrawal: false,
};

const SCRIPT_ANNOTATIONS: ReadonlySet<string> = new Set<string>([
  "tool",
  "icon",
  "static_unload",
]);

const SECTION_ANNOTATIONS: ReadonlySet<string> = new Set<string>([
  "export_category",
  "export_group",
  "export_subgroup",
]);

/**
 * Extracts explicit GDScript declarations and `##` documentation carriers from
 * one parsed source file.
 *
 * The scanner classifies non-underscore script classes, inner classes, enums,
 * functions, variables, constants, and signals without executing Godot scene or
 * preload semantics. All parser coordinates are copied into node-free records
 * before the parse session closes.
 *
 * @evidence contracts/common.md#principled-implementation Walks top-level and class-body scopes directly from tree-sitter-gdscript nodes, rooting top-level members under `class_name` when present, filtering underscore-prefixed private names, and attaching contiguous same-column `##` runs across leading declaration annotations.
 * @evidence contracts/common.md#clear-and-simple-design The scanner owns per-file syntax extraction and comment grouping; unit publication, conflict checks, and tag parsing stay in `EvidenceGdscriptAdapter`.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Unclassified class-level statements, duplicate `class_name` directives, and unreadable names emit incomplete diagnostics rather than shrinking the population.
 * @evidence contracts/common.md#meaningful-documentation The class comment states the public-surface boundary and ownership model; public and private helpers document their rules.
 * @evidence contracts/performance.md#efficient-algorithms Collects comments once and visits each top-level and class-body node once in linear time with map lookups by comment position.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work Each file is scanned once per analysis.
 * @evidence contracts/performance.md#bound-retention-and-release-resources Copies ranges and identifiers into node-free records before returning so no borrowed tree-sitter node escapes.
 */
export class EvidenceGdscriptFileScanner {
  private readonly declarations: IEvidenceGdscriptDeclaration[] = [];
  private readonly documentation: Map<string, IEvidenceGdscriptDocumentation> =
    new Map<string, IEvidenceGdscriptDocumentation>();
  private readonly carrierByNode: Map<string, IEvidenceGdscriptDocumentation> =
    new Map<string, IEvidenceGdscriptDocumentation>();
  private readonly diagnostics: IEvidenceDiagnostic[] = [];
  private readonly text: EvidenceSourceText;
  private complete: boolean = true;

  /**
   * Binds a scanner to one live GDScript parse session and captured source
   * file.
   *
   * Documentation runs are indexed upfront so declaration traversal can look up
   * adjacent `##` carriers in constant time.
   */
  public constructor(
    private readonly session: EvidenceParseSession,
    private readonly source: IEvidenceSourceFile,
  ) {
    this.text = new EvidenceSourceText(source.content);
    this.collectDocumentation();
  }

  /**
   * Scans the parsed GDScript file into a node-free file analysis.
   *
   * Top-level `class_name` is resolved first so all file-scope members inherit
   * it as their lexical owner regardless of declaration order.
   *
   * @evidence contracts/common.md#principled-implementation Resolves any top-level `class_name` owner first, then walks top-level declarations and nested class/enum bodies into node-free records.
   * @evidence contracts/common.md#clear-and-simple-design Per-construct extraction is factored into dedicated private methods.
   * @evidence contracts/common.md#prohibited-implementation-shortcuts Every unsupported top-level or class-level form sets `complete` to false with an error diagnostic.
   * @evidence contracts/common.md#meaningful-documentation States the ordering invariant for `class_name` and the returned node-free shape.
   * @evidence contracts/performance.md#efficient-algorithms Linear in the number of top-level, class-body, enum, and comment nodes.
   * @evidenceExclude contracts/performance.md#reuse-equivalent-work Each file is scanned once per analysis.
   * @evidence contracts/performance.md#bound-retention-and-release-resources Returns plain data records with no retained tree-sitter nodes.
   */
  public scan(): IEvidenceGdscriptFileAnalysis {
    const children: EvidenceNode[] = this.session.root.namedChildren;
    const scriptClass: IEvidenceGdscriptDeclaration | undefined =
      this.scanScriptClass(children);
    for (const node of children) {
      if (node.type === "class_name_statement") continue;
      this.scanMember(node, scriptClass);
    }
    return {
      source: this.source,
      declarations: this.declarations,
      documentation: Array.from(this.documentation.values()),
      diagnostics: this.diagnostics,
      complete: this.complete,
    };
  }

  /**
   * Finds and records the file's optional top-level `class_name` declaration.
   *
   * Multiple `class_name` statements in one file make ownership ambiguous and
   * mark the analysis incomplete.
   */
  private scanScriptClass(
    children: readonly EvidenceNode[],
  ): IEvidenceGdscriptDeclaration | undefined {
    const statements: EvidenceNode[] = children.filter(
      (node: EvidenceNode): boolean => node.type === "class_name_statement",
    );
    const first: EvidenceNode | undefined = statements[0];
    if (first === undefined) return undefined;
    for (let index: number = 1; index < statements.length; ++index) {
      const duplicate: EvidenceNode | undefined = statements[index];
      if (duplicate !== undefined)
        this.problem(
          "gdscript-duplicate-class-name",
          "A GDScript file cannot declare more than one class_name.",
          "Keep a single top-level class_name statement in this script.",
          duplicate,
        );
    }
    const name: string | undefined = this.extractName(first);
    if (name === undefined) {
      this.unreadableName(first);
      return undefined;
    }
    return this.recordDeclaration(first, "type", name, undefined, true);
  }

  /**
   * Classifies one top-level or class-body statement under its lexical owner.
   *
   * Inert directives (`extends`, `pass`, annotations, region markers, comments)
   * and constructors (`_init`) are skipped; unexpected executable statements at
   * class scope report an incomplete boundary.
   */
  private scanMember(
    node: EvidenceNode,
    owner: IEvidenceGdscriptDeclaration | undefined,
  ): void {
    switch (node.type) {
      case "comment":
      case "extends_statement":
      case "pass_statement":
      case "annotation":
      case "annotations":
      case "region_start":
      case "region_end":
      case "constructor_definition":
        return;
      case "class_definition":
        this.scanClassDefinition(node, owner);
        return;
      case "enum_definition":
        this.scanEnumDefinition(node, owner);
        return;
      case "function_definition":
        this.scanSimpleDeclaration(node, "function", owner);
        return;
      case "variable_statement":
      case "const_statement":
      case "signal_statement":
        this.scanSimpleDeclaration(node, "property", owner);
        return;
      default:
        this.problem(
          "gdscript-declaration-form",
          `Unsupported GDScript class-level statement '${node.type}'.`,
          "Move executable code inside a function or use a supported GDScript declaration.",
          node,
        );
    }
  }

  /**
   * Records an inner `class` declaration and recursively scans its body.
   *
   * Visibility propagates downward so members inside an underscore-prefixed
   * private inner class remain unpublished.
   */
  private scanClassDefinition(
    node: EvidenceNode,
    owner: IEvidenceGdscriptDeclaration | undefined,
  ): void {
    const name: string | undefined = this.extractName(node);
    if (name === undefined) {
      this.unreadableName(node);
      return;
    }
    const declaration: IEvidenceGdscriptDeclaration = this.recordDeclaration(
      node,
      "type",
      name,
      owner,
      false,
    );
    const body: EvidenceNode | null = node.childForFieldName("body");
    if (body === null) return;
    const members: EvidenceNode[] = body.namedChildren;
    for (const member of members) this.scanMember(member, declaration);
  }

  /**
   * Records a named or anonymous `enum` definition and its enumerators.
   *
   * A named enum creates a `type` owner for its enumerators; an anonymous enum
   * publishes its non-underscore enumerators directly under the enclosing
   * owner.
   */
  private scanEnumDefinition(
    node: EvidenceNode,
    owner: IEvidenceGdscriptDeclaration | undefined,
  ): void {
    const nameNode: EvidenceNode | null = node.childForFieldName("name");
    let memberOwner: IEvidenceGdscriptDeclaration | undefined = owner;
    if (nameNode !== null) {
      const name: string = nameNode.text.trim();
      if (name.length === 0) {
        this.unreadableName(node);
        return;
      }
      memberOwner = this.recordDeclaration(node, "type", name, owner, false);
    }
    const body: EvidenceNode | null = node.childForFieldName("body");
    if (body === null) return;
    const items: EvidenceNode[] = body.namedChildren;
    for (const item of items) {
      if (item.type === "comment") continue;
      if (item.type !== "enumerator") {
        this.problem(
          "gdscript-declaration-form",
          `Unsupported GDScript enum member '${item.type}'.`,
          "Declare named enumerators inside the enum body.",
          item,
        );
        continue;
      }
      const left: EvidenceNode | null = item.childForFieldName("left");
      const memberName: string | undefined =
        left === null ? undefined : left.text.trim();
      if (memberName === undefined || memberName.length === 0) {
        this.unreadableName(item);
        continue;
      }
      this.recordDeclaration(item, "property", memberName, memberOwner, false);
    }
  }

  /**
   * Records a function, variable, constant, or signal declaration.
   *
   * Missing names mark the file incomplete rather than silently dropping a
   * malformed declaration.
   */
  private scanSimpleDeclaration(
    node: EvidenceNode,
    symbol: EvidenceProgrammingSymbol,
    owner: IEvidenceGdscriptDeclaration | undefined,
  ): void {
    const name: string | undefined = this.extractName(node);
    if (name === undefined) {
      this.unreadableName(node);
      return;
    }
    this.recordDeclaration(node, symbol, name, owner, false);
  }

  /**
   * Materializes one declaration record and attaches its leading `##`
   * documentation if present.
   *
   * Attached sibling annotations immediately above the declaration are included
   * in the site span so review fingerprints detect annotation edits.
   */
  private recordDeclaration(
    node: EvidenceNode,
    symbol: EvidenceProgrammingSymbol,
    name: string,
    owner: IEvidenceGdscriptDeclaration | undefined,
    isScriptClass: boolean,
  ): IEvidenceGdscriptDeclaration {
    const leading: EvidenceNode[] = this.leadingAnnotations(
      node,
      isScriptClass,
    );
    const startNode: EvidenceNode = leading[0] ?? node;
    const range: IEvidenceSourceRange = this.text.range(
      startNode.startIndex,
      node.endIndex,
    );
    const identity: string[] =
      owner === undefined ? [name] : [...owner.identity, name];
    const visible: boolean =
      (owner === undefined || owner.public) && !name.startsWith("_");
    const siteId: string = `gdscript:${this.source.id}:site:${range.start.offset}:${range.end.offset}`;
    const site: IEvidenceUnitSite = {
      id: siteId,
      file: this.source.physicalPath,
      range,
      content: [range],
    };
    const declaration: IEvidenceGdscriptDeclaration = {
      id: `gdscript:${this.source.id}:declaration:${symbol}:${JSON.stringify(identity)}:${range.start.offset}`,
      name,
      symbol,
      identity,
      address: [...identity],
      site,
      public: visible,
      ...(owner === undefined ? {} : { ownerDeclarationId: owner.id }),
    };
    this.declarations.push(declaration);
    const documentation: IEvidenceGdscriptDocumentation | undefined =
      this.documentationFor(startNode);
    if (documentation !== undefined)
      this.attach(documentation, declaration.id, siteId);
    return declaration;
  }

  /**
   * Collects contiguous sibling `@annotation` nodes (and an adjacent leading
   * `extends` statement for `class_name`) immediately preceding a declaration
   * with no intervening blank line.
   *
   * Script-level annotations (`@tool`, `@icon`, `@static_unload`) and leading
   * `extends` attach only to `class_name`, and inspector section headers
   * (`@export_group`, etc.) never attach to individual declarations.
   */
  private leadingAnnotations(
    node: EvidenceNode,
    isScriptClass: boolean,
  ): EvidenceNode[] {
    const collected: EvidenceNode[] = [];
    let current: EvidenceNode = node;
    for (
      let previous: EvidenceNode | null = current.previousNamedSibling;
      previous !== null &&
      (previous.type === "annotation" ||
        (isScriptClass && previous.type === "extends_statement"));
      previous = current.previousNamedSibling
    ) {
      if (!this.adjacent(previous.endIndex, current.startIndex)) break;
      if (previous.type === "annotation") {
        const annotationName: string = this.annotationName(previous);
        if (SECTION_ANNOTATIONS.has(annotationName)) break;
        if (!isScriptClass && SCRIPT_ANNOTATIONS.has(annotationName)) break;
      }
      collected.unshift(previous);
      current = previous;
    }
    return collected;
  }

  /** Returns the identifier text of an `@annotation` node. */
  private annotationName(node: EvidenceNode): string {
    const identifier: EvidenceNode | undefined = node.namedChildren.find(
      (child: EvidenceNode): boolean => child.type === "identifier",
    );
    return identifier?.text ?? "";
  }

  /** Extracts the trimmed `name` field text from a declaration node. */
  private extractName(node: EvidenceNode): string | undefined {
    const nameNode: EvidenceNode | null = node.childForFieldName("name");
    if (nameNode === null) return undefined;
    const text: string = nameNode.text.trim();
    return text.length === 0 ? undefined : text;
  }

  /**
   * Looks up the immediately preceding `##` documentation carrier for a
   * declaration anchor node.
   */
  private documentationFor(
    anchor: EvidenceNode,
  ): IEvidenceGdscriptDocumentation | undefined {
    const previous: EvidenceNode | null = anchor.previousNamedSibling;
    if (previous === null || previous.type !== "comment") return undefined;
    const documentation: IEvidenceGdscriptDocumentation | undefined =
      this.carrierByNode.get(this.nodeKey(previous));
    if (documentation === undefined || !documentation.syntax.allowWithdrawal)
      return undefined;
    if (!this.adjacent(documentation.range.end.offset, anchor.startIndex))
      return undefined;
    if (!this.isLineLeading(documentation.range.start.offset)) return undefined;
    if (
      this.indentationColumn(documentation.range.start.offset) !==
      this.indentationColumn(anchor.startIndex)
    )
      return undefined;
    return documentation;
  }

  /** Returns true when only spaces or tabs precede `offset` on its source line. */
  private isLineLeading(offset: number): boolean {
    const lineStart: number = this.source.content.lastIndexOf("\n", offset - 1);
    const prefix: string = this.source.content.slice(lineStart + 1, offset);
    return /^[ \t\uFEFF]*$/u.test(prefix);
  }

  /**
   * Computes the one-based indentation column of `offset`, ignoring a leading
   * UTF-8 BOM on line 1.
   */
  private indentationColumn(offset: number): number {
    const lineStart: number =
      this.source.content.lastIndexOf("\n", offset - 1) + 1;
    const bom: number =
      lineStart === 0 && this.source.content.startsWith("\uFEFF") ? 1 : 0;
    return offset - lineStart - bom + 1;
  }

  /**
   * Groups contiguous same-column `##` runs and tagged ordinary `#` runs into
   * documentation carriers.
   *
   * Ordinary `#` comments are retained only when they carry Evidence-shaped
   * tags so misplaced tags inside comments surface as unsupported-host
   * diagnostics.
   */
  private collectDocumentation(): void {
    const comments: EvidenceNode[] = this.session.root
      .descendantsOfType("comment")
      .sort(
        (left: EvidenceNode, right: EvidenceNode): number =>
          left.startIndex - right.startIndex,
      );
    const consumed: Set<string> = new Set<string>();
    for (const first of comments) {
      if (consumed.has(this.nodeKey(first))) continue;
      const isDoc: boolean = this.isDocComment(first);
      const sequence: EvidenceNode[] = [first];
      consumed.add(this.nodeKey(first));
      let last: EvidenceNode = first;
      let next: EvidenceNode | null = last.nextNamedSibling;
      while (
        next !== null &&
        next.type === "comment" &&
        this.isDocComment(next) === isDoc &&
        this.indentationColumn(next.startIndex) ===
          this.indentationColumn(first.startIndex) &&
        this.adjacent(last.endIndex, next.startIndex)
      ) {
        sequence.push(next);
        consumed.add(this.nodeKey(next));
        last = next;
        next = last.nextNamedSibling;
      }
      const range: IEvidenceSourceRange = this.text.range(
        first.startIndex,
        last.endIndex,
      );
      const syntax: IEvidenceCommentSyntax = isDoc ? DOC_SYNTAX : LINE_SYNTAX;
      const raw: string = EvidenceDocumentation.read(
        this.source.content,
        "gdscript-probe",
        range,
        syntax,
      ).text;
      if (!isDoc && !this.hasAnnotation(raw)) continue;
      const documentation: IEvidenceGdscriptDocumentation =
        this.ensureDocumentation(range, syntax);
      for (const comment of sequence)
        this.carrierByNode.set(this.nodeKey(comment), documentation);
    }
  }

  /** Returns true when a comment node uses Godot's `##` documentation prefix. */
  private isDocComment(node: EvidenceNode): boolean {
    return node.text.startsWith("##");
  }

  /**
   * Checks whether two spans are separated only by whitespace with at most one
   * line break.
   */
  private adjacent(start: number, end: number): boolean {
    const gap: string = this.source.content.slice(start, end);
    return /^\s*$/u.test(gap) && !/\r?\n[ \t]*\r?\n/u.test(gap);
  }

  /**
   * Detects line-leading Evidence or withdrawal annotations inside a comment
   * probe.
   */
  private hasAnnotation(raw: string): boolean {
    return /(?:^|[\r\n])[ \t]*(?:#{2,4}[ \t]+)?@(evidenceExcludeReview|evidenceReview|evidenceExclude|evidence|link|internal|hidden|ignore)\b/u.test(
      raw,
    );
  }

  /** Appends one declaration-site attachment to a carrier without duplicates. */
  private attach(
    documentation: IEvidenceGdscriptDocumentation,
    declarationId: string,
    siteId: string,
  ): void {
    if (
      !documentation.attachments.some(
        (attachment): boolean =>
          attachment.declarationId === declarationId &&
          attachment.siteId === siteId,
      )
    )
      documentation.attachments.push({ declarationId, siteId });
  }

  /** Interns a documentation carrier by its exact UTF-16 range. */
  private ensureDocumentation(
    range: IEvidenceSourceRange,
    syntax: IEvidenceCommentSyntax,
  ): IEvidenceGdscriptDocumentation {
    const key: string = `${range.start.offset}:${range.end.offset}`;
    let entry: IEvidenceGdscriptDocumentation | undefined =
      this.documentation.get(key);
    if (entry === undefined) {
      entry = {
        id: `gdscript:${this.source.id}:documentation:${key}`,
        range,
        syntax,
        attachments: [],
      };
      this.documentation.set(key, entry);
    }
    return entry;
  }

  /** Builds a stable map key for one syntax node during a single parse session. */
  private nodeKey(node: EvidenceNode): string {
    return `${node.startIndex}:${node.endIndex}`;
  }

  /** Reports an unreadable declaration name and marks the scan incomplete. */
  private unreadableName(node: EvidenceNode): void {
    this.problem(
      "gdscript-declaration-name",
      "A GDScript declaration has no statically readable identifier.",
      "Use a named GDScript declaration supported by the pinned grammar.",
      node,
    );
  }

  /** Appends an error diagnostic and marks the file analysis incomplete. */
  private problem(
    code: string,
    message: string,
    repair: string,
    node: EvidenceNode,
  ): void {
    this.complete = false;
    this.diagnostics.push({
      code,
      severity: "error",
      message,
      repair,
      location: {
        file: this.source.physicalPath,
        range: this.session.range(node),
      },
    });
  }
}

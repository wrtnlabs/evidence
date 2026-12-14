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
import type { IEvidenceGdshaderDeclaration } from "./IEvidenceGdshaderDeclaration";
import type { IEvidenceGdshaderDocumentation } from "./IEvidenceGdshaderDocumentation";
import type { IEvidenceGdshaderFileAnalysis } from "./IEvidenceGdshaderFileAnalysis";

const BLOCK_DOC_SYNTAX: IEvidenceCommentSyntax = {
  opening: "/**",
  closing: "*/",
  linePrefix: "*",
  tagBoundaries: true,
  allowWithdrawal: true,
};

const LINE_DOC_SYNTAX: IEvidenceCommentSyntax = {
  opening: "///",
  closing: "",
  linePrefix: "///",
  tagBoundaries: true,
  allowWithdrawal: true,
};

const BLOCK_COMMENT_SYNTAX: IEvidenceCommentSyntax = {
  opening: "/*",
  closing: "*/",
  linePrefix: "*",
  tagBoundaries: true,
  allowWithdrawal: false,
};

const LINE_COMMENT_SYNTAX: IEvidenceCommentSyntax = {
  opening: "//",
  closing: "",
  linePrefix: "//",
  tagBoundaries: true,
  allowWithdrawal: false,
};

const CONDITIONAL_PREPROC: ReadonlySet<string> = new Set<string>([
  "preproc_if",
  "preproc_ifdef",
  "preproc_ifndef",
  "preproc_elif",
  "preproc_else",
  "preproc_endif",
]);

/**
 * Extracts explicit GDShader declarations and documentation carriers without
 * running the Godot shader preprocessor.
 *
 * The scanner classifies top-level structs, struct fields, functions, uniforms,
 * and constants, accepts conventional whole-file `#ifndef` include guards, and
 * treats stage-internal `varying` channels and shader directives as non-public
 * syntax. Conditional preprocessing outside a whole-file guard and unsupported
 * top-level constructs mark the analysis incomplete.
 *
 * @evidence contracts/common.md#principled-implementation Walks top-level `tree-sitter-gdshader` items, unwraps conventional whole-file `#ifndef`/`#define`/`#endif` guards, extracts structs, fields, functions, uniforms, and constants from their declarators, and attaches leading `/** *\/` or `///` documentation.
 * @evidence contracts/common.md#clear-and-simple-design The scanner owns per-file syntax extraction and comment grouping; unit publication, overload merging, and conflict diagnostics stay in `EvidenceGdshaderAdapter`.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Includes are never followed, and conditional preprocessing, `#undef`/`#pragma`, and unclassified top-level forms emit incomplete diagnostics rather than shrinking coverage.
 * @evidence contracts/common.md#meaningful-documentation The class comment defines the extraction boundary and preprocessor rules; public and private methods document each step.
 * @evidence contracts/performance.md#efficient-algorithms Collects comments once and walks top-level and struct-field nodes once in linear time using map lookups.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work Each file is scanned once per analysis.
 * @evidence contracts/performance.md#bound-retention-and-release-resources Copies names and ranges into node-free records before returning so no borrowed tree-sitter node escapes.
 */
export class EvidenceGdshaderFileScanner {
  private readonly declarations: IEvidenceGdshaderDeclaration[] = [];
  private readonly documentation: Map<string, IEvidenceGdshaderDocumentation> =
    new Map<string, IEvidenceGdshaderDocumentation>();
  private readonly carrierByNode: Map<string, IEvidenceGdshaderDocumentation> =
    new Map<string, IEvidenceGdshaderDocumentation>();
  private readonly diagnostics: IEvidenceDiagnostic[] = [];
  private readonly text: EvidenceSourceText;
  private complete: boolean = true;
  private conditionalDepth: number = 0;

  /**
   * Binds a scanner to one live GDShader parse session and captured source
   * file.
   *
   * Comments are indexed before walking declarations so adjacency lookups run
   * in constant time.
   */
  public constructor(
    private readonly session: EvidenceParseSession,
    private readonly source: IEvidenceSourceFile,
  ) {
    this.text = new EvidenceSourceText(source.content);
    this.collectDocumentation();
  }

  /**
   * Scans the parsed GDShader file into a node-free file analysis.
   *
   * Conventional whole-file include guards are unwrapped before walking
   * top-level items; any other conditional preprocessing marks the file
   * incomplete.
   *
   * @evidence contracts/common.md#principled-implementation Unwraps an optional whole-file include guard, classifies every top-level item, and returns node-free declarations, documentation carriers, and diagnostics.
   * @evidence contracts/common.md#clear-and-simple-design Delegates each declaration form to a focused private method.
   * @evidence contracts/common.md#prohibited-implementation-shortcuts Any unrecognized or surface-altering preprocessor construct sets `complete` to false with a diagnostic.
   * @evidence contracts/common.md#meaningful-documentation States guard unwrapping and the returned node-free shape.
   * @evidence contracts/performance.md#efficient-algorithms Linear in the number of top-level, struct-field, and comment nodes.
   * @evidenceExclude contracts/performance.md#reuse-equivalent-work Each file is scanned once per analysis.
   * @evidence contracts/performance.md#bound-retention-and-release-resources Returns plain data records with no retained tree-sitter nodes.
   */
  public scan(): IEvidenceGdshaderFileAnalysis {
    const items: EvidenceNode[] = this.unwrapIncludeGuard(
      this.session.root.namedChildren,
    );
    for (const item of items) this.scanTopLevel(item);
    return {
      source: this.source,
      declarations: this.declarations,
      documentation: Array.from(this.documentation.values()),
      diagnostics: this.diagnostics,
      complete: this.complete,
    };
  }

  /**
   * Unwraps a conventional whole-file `#ifndef GUARD / #define GUARD ...
   * #endif` include guard when no nested conditional preprocessing appears
   * inside it.
   */
  private unwrapIncludeGuard(items: readonly EvidenceNode[]): EvidenceNode[] {
    const nonComments: EvidenceNode[] = items.filter(
      (item: EvidenceNode): boolean => item.type !== "comment",
    );
    if (nonComments.length < 3) return [...items];
    const first: EvidenceNode | undefined = nonComments[0];
    const second: EvidenceNode | undefined = nonComments[1];
    const last: EvidenceNode | undefined = nonComments[nonComments.length - 1];
    if (
      first === undefined ||
      second === undefined ||
      last === undefined ||
      first.type !== "preproc_ifndef" ||
      second.type !== "preproc_define" ||
      last.type !== "preproc_endif"
    )
      return [...items];
    const guardName: string | undefined = first
      .childForFieldName("argument")
      ?.text.trim();
    const definedName: string | undefined = second
      .childForFieldName("name")
      ?.text.trim();
    if (
      guardName === undefined ||
      guardName.length === 0 ||
      guardName !== definedName
    )
      return [...items];
    // Reject nested conditionals so an `#else` branch cannot pair with the guard.
    for (let index: number = 2; index < nonComments.length - 1; ++index) {
      const inner: EvidenceNode | undefined = nonComments[index];
      if (inner !== undefined && CONDITIONAL_PREPROC.has(inner.type))
        return [...items];
    }
    const skipped: Set<string> = new Set<string>([
      this.nodeKey(first),
      this.nodeKey(second),
      this.nodeKey(last),
    ]);
    return items.filter(
      (item: EvidenceNode): boolean => !skipped.has(this.nodeKey(item)),
    );
  }

  /** Classifies one top-level GDShader item. */
  private scanTopLevel(item: EvidenceNode): void {
    switch (item.type) {
      case "comment":
      case "shader_type_statement":
      case "render_mode_statement":
      case "group_uniforms_declaration":
      case "preproc_include":
      case "preproc_define":
      case "preproc_define_func":
      case "varying_declaration":
        return;
      case "struct_definition":
        this.scanStruct(item);
        return;
      case "function_definition":
        this.scanFunction(item);
        return;
      case "uniform_declaration":
      case "const_declaration":
        this.scanDeclaratorStatement(item, undefined);
        return;
      case "preproc_if":
      case "preproc_ifdef":
      case "preproc_ifndef":
        if (this.conditionalDepth === 0)
          this.problem(
            "gdshader-preprocessor-conditional",
            "Conditional preprocessing can change the declared GDShader surface.",
            "Remove declaration-position preprocessor branches or analyze preprocessed shader source.",
            item,
          );
        ++this.conditionalDepth;
        return;
      case "preproc_elif":
      case "preproc_else":
        if (this.conditionalDepth === 0)
          this.problem(
            "gdshader-preprocessor-conditional",
            "Conditional preprocessing can change the declared GDShader surface.",
            "Remove declaration-position preprocessor branches or analyze preprocessed shader source.",
            item,
          );
        return;
      case "preproc_endif":
        if (this.conditionalDepth > 0) --this.conditionalDepth;
        else
          this.problem(
            "gdshader-preprocessor-conditional",
            "Conditional preprocessing can change the declared GDShader surface.",
            "Remove declaration-position preprocessor branches or analyze preprocessed shader source.",
            item,
          );
        return;
      case "preproc_undef":
      case "preproc_pragma":
        this.problem(
          "gdshader-preprocessor-directive",
          `GDShader preprocessor directive '${item.type}' cannot be evaluated statically.`,
          "Remove declaration-affecting preprocessor directives before checking coverage.",
          item,
        );
        return;
      case "expression_statement":
        if (item.text.trim() === ";") return;
        this.problem(
          "gdshader-declaration-form",
          `Unsupported top-level GDShader construct '${item.type}'.`,
          "Use an explicit GDShader struct, function, uniform, or const declaration.",
          item,
        );
        return;
      default:
        this.problem(
          "gdshader-declaration-form",
          `Unsupported top-level GDShader construct '${item.type}'.`,
          "Use an explicit GDShader struct, function, uniform, or const declaration.",
          item,
        );
    }
  }

  /**
   * Records a `struct` definition and each of its fields.
   *
   * Conditional preprocessing inside a struct body makes field membership
   * uncertain and marks the file incomplete.
   */
  private scanStruct(node: EvidenceNode): void {
    const nameNode: EvidenceNode | null = node.childForFieldName("name");
    const name: string | undefined = nameNode?.text.trim();
    if (name === undefined || name.length === 0) {
      this.unreadableName(node);
      return;
    }
    const documentation: IEvidenceGdshaderDocumentation | undefined =
      this.documentationFor(node);
    const structDeclaration: IEvidenceGdshaderDeclaration =
      this.recordDeclaration(node, "type", name, undefined, documentation);
    const fields: EvidenceNode | null = node.childForFieldName("fields");
    if (fields === null) return;
    const members: EvidenceNode[] = fields.namedChildren;
    for (const member of members) {
      if (member.type === "comment") continue;
      if (member.type === "field_definition") {
        this.scanDeclaratorStatement(member, structDeclaration);
        continue;
      }
      if (CONDITIONAL_PREPROC.has(member.type)) {
        this.problem(
          "gdshader-preprocessor-conditional",
          "Conditional preprocessing inside a GDShader struct can change its fields.",
          "Remove conditional branches inside the struct definition.",
          member,
        );
        continue;
      }
      this.problem(
        "gdshader-declaration-form",
        `Unsupported GDShader struct member '${member.type}'.`,
        "Declare explicit typed fields inside the struct.",
        member,
      );
    }
  }

  /** Records a top-level GDShader function definition. */
  private scanFunction(node: EvidenceNode): void {
    const declarator: EvidenceNode | null =
      node.childForFieldName("declarator");
    const name: string | undefined =
      declarator === null ? undefined : this.declaratorName(declarator);
    if (name === undefined) {
      this.unreadableName(node);
      return;
    }
    this.recordDeclaration(
      node,
      "function",
      name,
      undefined,
      this.documentationFor(node),
    );
  }

  /**
   * Records every declarator introduced by a `uniform`, `const`, or struct
   * field declaration.
   *
   * Comma-separated declarators share the statement's physical site and leading
   * documentation carrier.
   */
  private scanDeclaratorStatement(
    node: EvidenceNode,
    owner: IEvidenceGdshaderDeclaration | undefined,
  ): void {
    const declarators: EvidenceNode[] = node.childrenForFieldName("declarator");
    if (declarators.length === 0) {
      this.unreadableName(node);
      return;
    }
    const documentation: IEvidenceGdshaderDocumentation | undefined =
      this.documentationFor(node);
    for (const declarator of declarators) {
      const name: string | undefined = this.declaratorName(declarator);
      if (name === undefined) {
        this.unreadableName(declarator);
        continue;
      }
      this.recordDeclaration(node, "property", name, owner, documentation);
    }
  }

  /**
   * Unwraps `init_declarator` and nested `array_declarator` nodes to their
   * underlying identifier name.
   */
  private declaratorName(node: EvidenceNode): string | undefined {
    let current: EvidenceNode | null = node;
    while (current !== null) {
      if (current.type === "identifier") {
        const text: string = current.text.trim();
        return text.length === 0 ? undefined : text;
      }
      if (
        current.type === "init_declarator" ||
        current.type === "array_declarator"
      ) {
        current = current.childForFieldName("declarator");
        continue;
      }
      return undefined;
    }
    return undefined;
  }

  /**
   * Creates one declaration record and attaches its documentation carrier when
   * present.
   */
  private recordDeclaration(
    node: EvidenceNode,
    symbol: EvidenceProgrammingSymbol,
    name: string,
    owner: IEvidenceGdshaderDeclaration | undefined,
    documentation: IEvidenceGdshaderDocumentation | undefined,
  ): IEvidenceGdshaderDeclaration {
    const range: IEvidenceSourceRange = this.text.range(
      node.startIndex,
      node.endIndex,
    );
    const identity: string[] =
      owner === undefined ? [name] : [...owner.identity, name];
    const siteId: string = `gdshader:${this.source.id}:site:${range.start.offset}:${range.end.offset}`;
    const site: IEvidenceUnitSite = {
      id: siteId,
      file: this.source.physicalPath,
      range,
      content: [range],
    };
    const declaration: IEvidenceGdshaderDeclaration = {
      id: `gdshader:${this.source.id}:declaration:${symbol}:${JSON.stringify(identity)}:${range.start.offset}`,
      name,
      symbol,
      identity,
      address: [...identity],
      site,
      ...(owner === undefined ? {} : { ownerDeclarationId: owner.id }),
    };
    this.declarations.push(declaration);
    if (documentation !== undefined)
      this.attach(documentation, declaration.id, siteId);
    return declaration;
  }

  /**
   * Finds an immediately preceding `/** *\/` or `///` documentation carrier for
   * one declaration node.
   */
  private documentationFor(
    node: EvidenceNode,
  ): IEvidenceGdshaderDocumentation | undefined {
    const previous: EvidenceNode | null = node.previousNamedSibling;
    if (previous === null || previous.type !== "comment") return undefined;
    const documentation: IEvidenceGdshaderDocumentation | undefined =
      this.carrierByNode.get(this.nodeKey(previous));
    if (documentation === undefined || !documentation.syntax.allowWithdrawal)
      return undefined;
    if (!this.adjacent(documentation.range.end.offset, node.startIndex))
      return undefined;
    if (!this.isLineLeading(documentation.range.start.offset)) return undefined;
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
   * Collects `/** *\/` doc blocks, contiguous `///` line runs, and tagged
   * ordinary comments for unsupported-host reporting.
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
      const sequence: EvidenceNode[] = [first];
      consumed.add(this.nodeKey(first));
      let last: EvidenceNode = first;
      const isLine: boolean = first.text.startsWith("//");
      const family: string = this.commentFamily(first);
      if (isLine) {
        let next: EvidenceNode | null = last.nextNamedSibling;
        while (
          next !== null &&
          next.type === "comment" &&
          this.commentFamily(next) === family &&
          this.indentationColumn(next.startIndex) ===
            this.indentationColumn(first.startIndex) &&
          this.adjacent(last.endIndex, next.startIndex)
        ) {
          sequence.push(next);
          consumed.add(this.nodeKey(next));
          last = next;
          next = last.nextNamedSibling;
        }
      }
      const range: IEvidenceSourceRange = this.text.range(
        first.startIndex,
        last.endIndex,
      );
      const syntax: IEvidenceCommentSyntax = this.commentSyntax(family);
      const supported: boolean = syntax.allowWithdrawal;
      const raw: string = EvidenceDocumentation.read(
        this.source.content,
        "gdshader-probe",
        range,
        syntax,
      ).text;
      if (!supported && !this.hasAnnotation(raw)) continue;
      const documentation: IEvidenceGdshaderDocumentation =
        this.ensureDocumentation(range, syntax);
      for (const comment of sequence)
        this.carrierByNode.set(this.nodeKey(comment), documentation);
    }
  }

  /** Classifies a comment token into one of GDShader's four comment families. */
  private commentFamily(node: EvidenceNode): string {
    const text: string = node.text;
    if (text.startsWith("///")) return "///";
    if (text.startsWith("//")) return "//";
    if (
      text.startsWith("/**") &&
      text.endsWith("*/") &&
      text.length >= 5 &&
      !text.startsWith("/***")
    )
      return "/**";
    return "/*";
  }

  /** Maps a comment family key to its `IEvidenceCommentSyntax` descriptor. */
  private commentSyntax(family: string): IEvidenceCommentSyntax {
    if (family === "/**") return BLOCK_DOC_SYNTAX;
    if (family === "///") return LINE_DOC_SYNTAX;
    if (family === "/*") return BLOCK_COMMENT_SYNTAX;
    return LINE_COMMENT_SYNTAX;
  }

  /**
   * Checks whether two source offsets are separated only by whitespace with no
   * blank line.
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
    documentation: IEvidenceGdshaderDocumentation,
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
  ): IEvidenceGdshaderDocumentation {
    const key: string = `${range.start.offset}:${range.end.offset}`;
    let entry: IEvidenceGdshaderDocumentation | undefined =
      this.documentation.get(key);
    if (entry === undefined) {
      entry = {
        id: `gdshader:${this.source.id}:documentation:${key}`,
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

  /** Reports an unreadable declarator name and marks the scan incomplete. */
  private unreadableName(node: EvidenceNode): void {
    this.problem(
      "gdshader-declarator-name",
      "A GDShader declaration has no statically readable identifier.",
      "Use a named GDShader declaration supported by the pinned grammar.",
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

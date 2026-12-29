import typia from "typia";
import { EvidenceInventoryIndex } from "../../internal/EvidenceInventoryIndex";
import { EvidenceParser } from "../../parsers/EvidenceParser";
import { EvidenceParserError } from "../../parsers/EvidenceParserError";
import type { EvidenceParseSession } from "../../parsers/EvidenceParseSession";
import type { IEvidenceAdapter } from "../../structures/IEvidenceAdapter";
import type { IEvidenceInventory } from "../../structures/IEvidenceInventory";
import type { IEvidenceSourceSnapshot } from "../../structures/IEvidenceSourceSnapshot";
import type { IEvidenceSourceDiagnostic } from "../../structures/IEvidenceSourceDiagnostic";
import type { IEvidenceDiagnostic } from "../../structures/IEvidenceDiagnostic";
import { EvidenceBloodFileScanner } from "./EvidenceBloodFileScanner";

/**
 * Extracts the declared public surface of Blood source files.
 *
 * Each address starts at a selected file. Namespaces qualify declarations until
 * the next namespace directive. The adapter does not execute tests, derive
 * implementations or evaluate compile-time code.
 *
 * @evidence contracts/common.md#principled-implementation Uses the pinned Blood grammar and a file-local scanner for explicit declarations and comment ownership.
 * @evidence contracts/common.md#clear-and-simple-design The adapter owns parser lifetime and the inventory. The scanner owns Blood syntax and attachment.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Extraction reads the selected sources without invoking a compiler or inferring generated declarations.
 * @evidence contracts/common.md#meaningful-documentation Documents file ownership, namespace extent and the limits of declared-source extraction.
 * @evidence contracts/performance.md#efficient-algorithms One parse per file supplies the scanner with declarations and comments. The shared index reconciles the resulting records.
 * @evidence contracts/performance.md#reuse-equivalent-work Files share a parser runtime within each analysis. Inventories are fresh for each input snapshot.
 * @evidence contracts/performance.md#bound-retention-and-release-resources Each analysis closes its parser in finally and returns records without tree nodes.
 */
export class EvidenceBloodAdapter implements IEvidenceAdapter<"blood"> {
  /** Selects the Blood grammar for .blood files. */
  public get type(): "blood" {
    return "blood";
  }

  /**
   * Preserves discovery and parse failures alongside readable files.
   *
   * A failed file makes the whole inventory incomplete. Each parse releases its
   * tree before the next file so a scan retains at most one syntax tree.
   *
   * @evidence contracts/common.md#principled-implementation Clones the validated snapshot and retains both source and parser diagnostics. Only complete inventories can certify coverage.
   * @evidence contracts/common.md#clear-and-simple-design Each file contributes through one scanner before the common index checks identities and attachments.
   * @evidence contracts/common.md#prohibited-implementation-shortcuts Parser errors keep their codes and source locations without a fallback scan.
   * @evidence contracts/common.md#meaningful-documentation Describes partial results, completeness and tree lifetime.
   * @evidence contracts/performance.md#efficient-algorithms Traverses all selected files once in snapshot order. Cloning and reconciliation scale with the input and emitted records.
   * @evidence contracts/performance.md#reuse-equivalent-work One parser caches the pinned grammar across files. Results depend on source content, addresses and discovery diagnostics.
   * @evidence contracts/performance.md#bound-retention-and-release-resources The parse callback owns its scanner and tree references. The parser closes on both success and failure.
   */
  public async analyze(
    snapshot: IEvidenceSourceSnapshot,
  ): Promise<IEvidenceInventory> {
    const input: IEvidenceSourceSnapshot = structuredClone(
      typia.assert(snapshot),
    );
    const inventory: IEvidenceInventory = {
      schemaVersion: 1,
      sources: input.files,
      dependencies: input.dependencies,
      complete: input.complete,
      annotationRanges: [],
      units: [],
      addresses: [],
      hosts: [],
      declarations: [],
      reviews: [],
      diagnostics: input.diagnostics.map(
        (issue: IEvidenceSourceDiagnostic): IEvidenceDiagnostic => ({
          code: `source-${issue.code}`,
          severity: "error",
          message: issue.message,
          repair: "Restore access to the selected Blood source.",
          location: { file: issue.path },
        }),
      ),
    };
    const parser: EvidenceParser = new EvidenceParser();
    try {
      for (const source of input.files) {
        const file: string =
          source.addresses[0]?.relative ?? source.physicalPath;
        try {
          await parser.parse(
            { type: this.type, file, content: source.content },
            (session: EvidenceParseSession): void =>
              new EvidenceBloodFileScanner(session, source, inventory).scan(),
          );
        } catch (error: unknown) {
          const failure: EvidenceParserError | undefined =
            error instanceof EvidenceParserError ? error : undefined;
          inventory.complete = false;
          inventory.diagnostics.push({
            code: `blood-${failure?.code ?? "parse-failed"}`,
            severity: "error",
            message: error instanceof Error ? error.message : String(error),
            repair:
              "Check the Blood source and grammar support before evaluating coverage.",
            location: {
              file: source.physicalPath,
              ...(failure?.range === undefined ? {} : { range: failure.range }),
            },
          });
        }
      }
      return new EvidenceInventoryIndex([inventory]).snapshot();
    } finally {
      await parser.close();
    }
  }
}

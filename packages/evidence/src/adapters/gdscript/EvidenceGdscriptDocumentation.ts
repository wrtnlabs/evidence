import { EvidenceDocumentation } from "../../parsers/EvidenceDocumentation";
import { EvidenceDocumentationExamples } from "../../parsers/EvidenceDocumentationExamples";
import type { IEvidenceDocumentation } from "../../structures/IEvidenceDocumentation";
import type { IEvidenceSourceFile } from "../../structures/IEvidenceSourceFile";
import type { IEvidenceGdscriptDocumentation } from "./IEvidenceGdscriptDocumentation";

/**
 * Reads GDScript documentation carriers while preserving source coordinates and
 * masking embedded examples.
 *
 * `EvidenceGdscriptAdapter` uses this reader so annotations inside GDScript
 * BBCode `[codeblock]`/`[code]` regions or HTML `<pre>`/`<code>` blocks remain
 * inert while real annotations keep their exact source spans.
 *
 * @evidence contracts/common.md#principled-implementation GDScript `##` carriers are normalized through EvidenceDocumentation, then BBCode code blocks (respecting Markdown code precedence) and HTML example elements are masked in place with spaces.
 * @evidence contracts/common.md#clear-and-simple-design The namespace only maps and masks carriers; classification and attachment stay in the scanner.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Characters are replaced in place rather than removed so every surviving annotation keeps its true source offset.
 * @evidence contracts/common.md#meaningful-documentation The namespace and exported function describe which carrier forms are masked and how offsets stay intact.
 * @evidenceExclude contracts/performance.md#efficient-algorithms The namespace only groups its exported functions, which each own their processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work The namespace owns no cached result; any reuse belongs to its member functions.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources Grouping functions acquires no resource; member functions own any resource they use.
 */
export namespace EvidenceGdscriptDocumentation {
  /**
   * Normalizes one GDScript carrier and masks embedded examples without moving
   * offsets.
   *
   * Only `##` documentation carriers receive BBCode and HTML example masking;
   * ordinary `#` carriers keep their raw mapped text so unsupported tags report
   * accurate diagnostics.
   *
   * @evidence contracts/common.md#principled-implementation EvidenceDocumentation normalizes delimiters and line prefixes, and `##` carriers mask BBCode code regions before HTML example masking.
   * @evidence contracts/common.md#clear-and-simple-design Composes EvidenceDocumentation with BBCode and shared HTML masking helpers.
   * @evidence contracts/common.md#prohibited-implementation-shortcuts Newlines are never replaced, preserving every line and column coordinate.
   * @evidence contracts/common.md#meaningful-documentation The comment states which carriers are masked and why offsets remain unchanged.
   * @evidence contracts/performance.md#efficient-algorithms Linear in carrier length across normalization, BBCode scan, and HTML masking.
   * @evidenceExclude contracts/performance.md#reuse-equivalent-work Each carrier is read once per pass.
   * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources Returns a fresh documentation object owned by the caller with no retained state.
   */
  export function read(
    source: IEvidenceSourceFile,
    documentation: IEvidenceGdscriptDocumentation,
    hostId: string,
  ): IEvidenceDocumentation {
    const parsed: IEvidenceDocumentation = EvidenceDocumentation.read(
      source.content,
      hostId,
      documentation.range,
      documentation.syntax,
    );
    if (!documentation.syntax.allowWithdrawal) return parsed;
    return {
      ...parsed,
      text: mask(parsed.text),
    };
  }

  /**
   * Masks GDScript BBCode code regions and HTML example tags in precedence
   * order.
   *
   * Markdown fenced and inline code regions prevent literal BBCode delimiters
   * from opening an example across real Evidence statements.
   */
  function mask(input: string): string {
    const characters: string[] = input.split("");
    const markdown: readonly boolean[] =
      EvidenceDocumentationExamples.markdownCode(input);
    let opening: number | undefined;
    let closingTag: string | undefined;
    for (const match of input.matchAll(
      /\[(?:(codeblocks|codeblock|code)(?:\s+[^\]]*)?|\/(codeblocks|codeblock|code))\]/giu,
    )) {
      const index: number = match.index;
      const openTag: string | undefined = match[1]?.toLowerCase();
      const closeTag: string | undefined = match[2]?.toLowerCase();
      if (opening === undefined) {
        if (openTag !== undefined && markdown[index] !== true) {
          opening = index;
          closingTag = openTag;
        }
      } else if (closeTag !== undefined && closeTag === closingTag) {
        hide(characters, opening, index + match[0].length);
        opening = undefined;
        closingTag = undefined;
      }
    }
    if (opening !== undefined) hide(characters, opening, input.length);
    EvidenceDocumentationExamples.maskHtml(characters, characters.join(""), [
      "pre",
      "code",
    ]);
    return characters.join("");
  }

  /**
   * Replaces characters with spaces while retaining line endings.
   *
   * Keeping LF and CR intact preserves mapped line numbers and offsets for any
   * tags that appear after the masked example.
   */
  function hide(characters: string[], start: number, end: number): void {
    for (let index: number = start; index < end; ++index)
      if (characters[index] !== "\n" && characters[index] !== "\r")
        characters[index] = " ";
  }
}

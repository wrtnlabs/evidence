import { EvidenceDocumentation } from "../../parsers/EvidenceDocumentation";
import { EvidenceDocumentationExamples } from "../../parsers/EvidenceDocumentationExamples";
import type { IEvidenceDocumentation } from "../../structures/IEvidenceDocumentation";
import type { IEvidenceSourceFile } from "../../structures/IEvidenceSourceFile";
import type { IEvidenceGdshaderDocumentation } from "./IEvidenceGdshaderDocumentation";

/**
 * Reads GDShader documentation carriers while preserving source coordinates and
 * masking HTML examples.
 *
 * `EvidenceGdshaderAdapter` uses this reader so annotations inside `<pre>` or
 * `<code>` examples remain inert while real annotations keep their exact source
 * offsets.
 *
 * @evidence contracts/common.md#principled-implementation Documentation carriers are normalized through EvidenceDocumentation with GDShader's comment delimiters, and HTML example regions are masked in place with spaces.
 * @evidence contracts/common.md#clear-and-simple-design The namespace only maps and masks carriers; classification and attachment belong to the scanner.
 * @evidence contracts/common.md#prohibited-implementation-shortcuts Masked characters keep their positions so surviving tag diagnostics keep exact source coordinates.
 * @evidence contracts/common.md#meaningful-documentation The namespace and exported function explain which carriers receive masking and why offsets stay aligned.
 * @evidenceExclude contracts/performance.md#efficient-algorithms The namespace only groups its exported functions, which each own their processing strategy.
 * @evidenceExclude contracts/performance.md#reuse-equivalent-work The namespace owns no cached result; any reuse belongs to its member functions.
 * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources Grouping functions acquires no resource; member functions own any resource they use.
 */
export namespace EvidenceGdshaderDocumentation {
  /**
   * Maps one GDShader carrier and masks HTML example blocks in place.
   *
   * Only `/** *\/` and `///` documentation carriers are masked; ordinary `//`
   * and `/* *\/` carriers preserve their mapped text so unsupported tags report
   * accurate diagnostics.
   *
   * @evidence contracts/common.md#principled-implementation Normalizes delimiters with EvidenceDocumentation and replaces `<pre>` and `<code>` regions with spaces using EvidenceDocumentationExamples.maskHtml.
   * @evidence contracts/common.md#clear-and-simple-design Composes EvidenceDocumentation with the shared HTML example masker.
   * @evidence contracts/common.md#prohibited-implementation-shortcuts Preserves line endings and offsets by masking in place rather than slicing characters out.
   * @evidence contracts/common.md#meaningful-documentation States which comment kinds are masked and how source coordinates stay intact.
   * @evidence contracts/performance.md#efficient-algorithms Linear in carrier length.
   * @evidenceExclude contracts/performance.md#reuse-equivalent-work Each carrier is read once per pass.
   * @evidenceExclude contracts/performance.md#bound-retention-and-release-resources Returns a fresh documentation object owned by the caller with no retained state.
   */
  export function read(
    source: IEvidenceSourceFile,
    documentation: IEvidenceGdshaderDocumentation,
    hostId: string,
  ): IEvidenceDocumentation {
    const parsed: IEvidenceDocumentation = EvidenceDocumentation.read(
      source.content,
      hostId,
      documentation.range,
      documentation.syntax,
    );
    if (!documentation.syntax.allowWithdrawal) return parsed;
    const characters: string[] = parsed.text.split("");
    EvidenceDocumentationExamples.maskHtml(characters, parsed.text, [
      "pre",
      "code",
    ]);
    return {
      ...parsed,
      text: characters.join(""),
    };
  }
}

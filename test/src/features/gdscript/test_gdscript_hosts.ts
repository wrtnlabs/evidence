import {
  EvidenceFingerprint,
  EvidenceGdscriptAdapter,
  EvidenceInventory,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceDeclaration,
  IEvidenceInventory,
  IEvidenceUnit,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Attaches GDScript `##` documentation with exact coordinates, example masking,
 * withdrawal propagation, and unsupported-carrier diagnostics.
 *
 * BBCode code blocks, Markdown fences, and HTML example elements inside `##`
 * comments must not fabricate declarations, while annotation edits on `@export`
 * change review fingerprints and ordinary `#` tags surface as unsupported.
 *
 * 1. Analyze a CRLF GDScript source containing astral Unicode text, BBCode,
 *    Markdown, and HTML examples, `@internal` withdrawal on an inner class, and
 *    `@export` metadata.
 * 2. Assert exact surviving targets, UTF-16 offsets, line numbers, hidden
 *    descendant resolution, and fingerprint stability versus semantic edits.
 * 3. Analyze ordinary `#` comments, private declarations, and function-body `##`
 *    comments with tags, requiring `unsupported-annotation-host`.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceGdscriptAdapter on doc comments, examples, withdrawals, fingerprint edits, and unsupported carriers, asserting every observable output.
 * @evidence contracts/testing.md#independent-expectations Coordinates are computed directly from source text; fingerprint stability and invalidation are asserted relationally across edits.
 * @evidence contracts/testing.md#distinguishing-cases Covers BBCode/Markdown/HTML masking (including codeblocks, malformed close, and unclosed BBCode), CRLF/BOM/astral UTF-16 offsets, enumerator docs, withdrawal inheritance, annotation-included fingerprints, trailing comment non-attachment, and all unsupported host positions.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdscript_hosts is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdscript_hosts(): Promise<void> {
  const source: string = dedent`
    ## 계약 🔎
    ## @evidence docs/spec.md#player Implements the player script.
    class_name Player

    ## @internal Withdraws nested class and its members.
    class Retired:
    	var child: int = 1

    ## Exported health value.
    ## @evidence docs/spec.md#hp Stores player HP.
    @export_range(1, 100)
    var hp: int = 100

    ## Examples:
    ## [codeblock]
    ## @evidence docs/spec.md#bbcode Inert BBCode example.
    ## [/codeblock]
    ## ~~~gdscript
    ## @evidence docs/spec.md#fenced Inert fenced example.
    ## ~~~
    ## <pre>
    ## @evidence docs/spec.md#html Inert HTML example.
    ## </pre>
    func sample() -> int:
    	return hp
  `.replaceAll("\n", "\r\n");

  const adapter: EvidenceGdscriptAdapter = new EvidenceGdscriptAdapter();
  const inventory: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create("src/player.gd", source),
  );

  TestValidator.equals(
    "GDScript documentation examples remain inert",
    inventory.declarations.map(
      (item: IEvidenceDeclaration): string => item.target,
    ),
    ["docs/spec.md#player", "docs/spec.md#hp"],
  );
  TestValidator.equals(
    "no diagnostics on valid doc comments",
    inventory.diagnostics,
    [],
  );
  const first: IEvidenceDeclaration | undefined = inventory.declarations[0];
  if (first === undefined || first.location.range === undefined)
    throw new Error("Missing first declaration range.");
  TestValidator.equals(
    "UTF-16 offset after astral text",
    first.location.range.start.offset,
    source.indexOf("@evidence"),
  );
  TestValidator.equals("CRLF source line", first.location.range.start.line, 2);

  const selected: string[] = inventory.units.map(
    (unit: IEvidenceUnit): string => unit.id,
  );
  const graph: EvidenceInventory = new EvidenceInventory([inventory]);
  TestValidator.equals(
    "withdrawn inner class hides descendant",
    graph.resolve(
      {
        file: "/project/src/player.gd",
        segments: ["Player", "Retired", "child"],
      },
      selected,
    ).status,
    "hidden",
  );

  const hpUnit: IEvidenceUnit | undefined = inventory.units.find(
    (unit: IEvidenceUnit): boolean => unit.name === "hp",
  );
  if (hpUnit === undefined) throw new Error("Missing hp unit.");
  const rewritten: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "src/player.gd",
      source.replace("Stores player HP.", "Records player health points."),
    ),
  );
  TestValidator.equals(
    "annotation prose rewrite preserves fingerprint",
    EvidenceFingerprint.inspect(inventory, hpUnit.id).fingerprint,
    EvidenceFingerprint.inspect(rewritten, hpUnit.id).fingerprint,
  );
  const annotationChanged: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "src/player.gd",
      source.replace("@export_range(1, 100)", "@export_range(1, 200)"),
    ),
  );
  TestValidator.notEquals(
    "leading @export annotation change invalidates fingerprint",
    EvidenceFingerprint.inspect(inventory, hpUnit.id).fingerprint,
    EvidenceFingerprint.inspect(annotationChanged, hpUnit.id).fingerprint,
  );

  for (const tag of [
    "evidence",
    "evidenceExclude",
    "evidenceReview",
    "evidenceExcludeReview",
    "link",
  ]) {
    const unsupported: IEvidenceInventory = await adapter.analyze(
      EvidenceTestSourceSnapshot.create(
        "src/unsupported.gd",
        `# @${tag} docs/spec.md#player Ordinary comment.\nfunc run() -> void:\n\tpass\n`,
      ),
    );
    TestValidator.equals(
      `${tag} ordinary # comment never acknowledges`,
      unsupported.declarations,
      [],
    );
    TestValidator.equals(
      `${tag} ordinary # comment never reviews`,
      unsupported.reviews,
      [],
    );
    TestValidator.equals(
      `${tag} unsupported diagnostic`,
      unsupported.diagnostics.map((item): string => item.code),
      ["unsupported-annotation-host"],
    );
  }

  for (const content of [
    "## @evidence docs/spec.md#private Private member.\nvar _hidden: int = 1\n",
    "func run() -> void:\n\t## @evidence docs/spec.md#local Body comment.\n\tvar local: int = 1\n",
    "var a: int = 1 ## @evidence docs/spec.md#trailing Trailing doc comment.\nvar b: int = 2\n",
    '## @evidence docs/spec.md#section Section header comment.\n@export_group("Stats")\nvar speed: int = 1\n',
  ]) {
    const unsupported: IEvidenceInventory = await adapter.analyze(
      EvidenceTestSourceSnapshot.create("src/unsupported.gd", content),
    );
    TestValidator.equals(
      "nonpublic GDScript doc never acknowledges",
      unsupported.declarations,
      [],
    );
    TestValidator.equals(
      "nonpublic GDScript doc reports unsupported host",
      unsupported.diagnostics.map((item): string => item.code),
      ["unsupported-annotation-host"],
    );
  }

  const edgeSource: string =
    "\uFEFF" +
    dedent`
      ## BOM script header.
      ## @evidence docs/spec.md#bom Covers BOM script class.
      extends Node
      class_name BomScript

      enum Mode {
      	## @evidence docs/spec.md#fast Covers enumerator host.
      	FAST = 0,
      }

      ## @evidence docs/spec.md#setget Covers property with inline set/get.
      var health: int = 100:
      	set(value):
      		health = max(0, value)
      	get:
      		return health

      ## @evidence docs/spec.md#abstract Covers abstract method.
      @abstract
      func tick(delta: float) -> void

      ## [codeblocks]
      ## [gdscript]
      ## @evidence docs/spec.md#codeblocks Inert codeblocks example.
      ## [/gdscript]
      ## [/codeblocks]
      ## [codeblock lang=gdscript]
      ## @evidence docs/spec.md#malformed-close First inert tag.
      ## [/codeblock invalid="1"]
      ## @evidence docs/spec.md#malformed-close-2 Second inert tag.
      ## [/codeblock]
      ## @evidence docs/spec.md#after-bbcode Real tag after BBCode.
      ## [codeblock]
      ## @evidence docs/spec.md#unclosed Inert unclosed BBCode tag.
      func run(...args: Array) -> void:
      	pass
    `;
  const edgeInventory: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create("src/edge.gd", edgeSource),
  );
  TestValidator.equals(
    "BOM, enumerator doc, and BBCode boundary targets",
    edgeInventory.declarations
      .map((item: IEvidenceDeclaration): string => item.target)
      .sort((left: string, right: string): number => left.localeCompare(right)),
    [
      "docs/spec.md#abstract",
      "docs/spec.md#after-bbcode",
      "docs/spec.md#bom",
      "docs/spec.md#fast",
      "docs/spec.md#setget",
    ],
  );
  TestValidator.equals(
    "edge GDScript inventory has no diagnostics",
    edgeInventory.diagnostics,
    [],
  );
}

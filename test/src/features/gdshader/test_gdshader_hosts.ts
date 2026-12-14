import {
  EvidenceFingerprint,
  EvidenceGdshaderAdapter,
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
 * Attaches GDShader `/** *\/` and `///` documentation with exact coordinates,
 * HTML example masking, struct withdrawal propagation, and unsupported-carrier
 * diagnostics.
 *
 * 1. Analyze a CRLF GDShader source with astral Unicode text, both `/** *\/` and
 *    `///` doc comments, fenced and HTML examples, `@internal` on a struct, and
 *    a comma-separated `const` declaration.
 * 2. Assert surviving targets, exact UTF-16 offset and CRLF line coordinates,
 *    hidden field resolution, and fingerprint stability versus semantic edits.
 * 3. Verify ordinary `//` and `/* *\/` comments, doc comments on `varying`, and
 *    doc comments inside function bodies report `unsupported-annotation-host`.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceGdshaderAdapter on doc comments, examples, withdrawals, fingerprints, and unsupported carriers and asserts observable outputs.
 * @evidence contracts/testing.md#independent-expectations Coordinates are computed from the source string; fingerprint invariance and invalidation are asserted relationally across edits.
 * @evidence contracts/testing.md#distinguishing-cases Covers /** *\/ and /// carriers, HTML and Markdown examples, CRLF/BOM/astral offsets, struct and overload withdrawal cascade, trailing comment non-attachment, and all unsupported comment placements.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdshader_hosts is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdshader_hosts(): Promise<void> {
  const source: string = dedent`
    shader_type canvas_item;

    /**
     * 계약 🔎
     * @evidence docs/spec.md#color Exposes the tint uniform.
     */
    uniform vec4 tint = vec4(1.0);

    /// Shared bounds.
    /// @evidence docs/spec.md#bounds Defines alpha clamp bounds.
    const float MIN_A = 0.0, MAX_A = 1.0;

    /** @internal Withdraws retired struct and its fields. */
    struct Retired {
        float field;
    };

    /**
     * Examples:
     * ~~~glsl
     * @evidence docs/spec.md#fenced Inert fenced example.
     * ~~~
     * <pre>
     * @evidence docs/spec.md#html Inert HTML example.
     * </pre>
     */
    void fragment() {
        COLOR = tint;
    }
  `.replaceAll("\n", "\r\n");

  const adapter: EvidenceGdshaderAdapter = new EvidenceGdshaderAdapter();
  const inventory: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create("shaders/flash.gdshader", source),
  );

  TestValidator.equals(
    "GDShader documentation examples remain inert",
    inventory.declarations
      .map((item: IEvidenceDeclaration): string => item.target)
      .sort((left: string, right: string): number => left.localeCompare(right)),
    ["docs/spec.md#bounds", "docs/spec.md#color"],
  );
  TestValidator.equals(
    "no diagnostics on valid doc comments",
    inventory.diagnostics,
    [],
  );

  const first: IEvidenceDeclaration | undefined = inventory.declarations.find(
    (item: IEvidenceDeclaration): boolean =>
      item.target === "docs/spec.md#color",
  );
  if (first === undefined || first.location.range === undefined)
    throw new Error("Missing first declaration range.");
  TestValidator.equals(
    "UTF-16 offset after astral text",
    first.location.range.start.offset,
    source.indexOf("@evidence"),
  );
  TestValidator.equals("CRLF source line", first.location.range.start.line, 5);

  const selected: string[] = inventory.units.map(
    (unit: IEvidenceUnit): string => unit.id,
  );
  const graph: EvidenceInventory = new EvidenceInventory([inventory]);
  TestValidator.equals(
    "withdrawn struct hides its field",
    graph.resolve(
      {
        file: "/project/shaders/flash.gdshader",
        segments: ["Retired", "field"],
      },
      selected,
    ).status,
    "hidden",
  );

  const tintUnit: IEvidenceUnit | undefined = inventory.units.find(
    (unit: IEvidenceUnit): boolean => unit.name === "tint",
  );
  if (tintUnit === undefined) throw new Error("Missing tint unit.");
  const rewritten: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "shaders/flash.gdshader",
      source.replace("Exposes the tint uniform.", "Sets the material tint."),
    ),
  );
  TestValidator.equals(
    "annotation prose rewrite preserves fingerprint",
    EvidenceFingerprint.inspect(inventory, tintUnit.id).fingerprint,
    EvidenceFingerprint.inspect(rewritten, tintUnit.id).fingerprint,
  );
  const mutated: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "shaders/flash.gdshader",
      source.replace("vec4(1.0);", "vec4(0.5);"),
    ),
  );
  TestValidator.notEquals(
    "semantic uniform default change invalidates fingerprint",
    EvidenceFingerprint.inspect(inventory, tintUnit.id).fingerprint,
    EvidenceFingerprint.inspect(mutated, tintUnit.id).fingerprint,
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
        "shaders/unsupported.gdshader",
        `shader_type canvas_item;\n// @${tag} docs/spec.md#color Ordinary line comment.\nvoid fragment() {}\n`,
      ),
    );
    TestValidator.equals(
      `${tag} ordinary comment never acknowledges`,
      unsupported.declarations,
      [],
    );
    TestValidator.equals(
      `${tag} ordinary comment never reviews`,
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
    "shader_type canvas_item;\n/* @evidence docs/spec.md#block Ordinary block comment. */\nvoid fragment() {}\n",
    "shader_type canvas_item;\n/** @evidence docs/spec.md#varying Varying is internal. */\nvarying float v;\n",
    "shader_type canvas_item;\nvoid fragment() {\n    /** @evidence docs/spec.md#local Body doc. */\n    float local = 1.0;\n}\n",
    "shader_type canvas_item;\nuniform float a = 1.0; /// @evidence docs/spec.md#trailing Trailing line doc.\nuniform float b = 2.0;\n",
    "shader_type canvas_item;\nuniform float a = 1.0; /** @evidence docs/spec.md#trailing-block Trailing block doc. */\nuniform float b = 2.0;\n",
  ]) {
    const unsupported: IEvidenceInventory = await adapter.analyze(
      EvidenceTestSourceSnapshot.create(
        "shaders/unsupported.gdshader",
        content,
      ),
    );
    TestValidator.equals(
      "nonpublic GDShader doc never acknowledges",
      unsupported.declarations,
      [],
    );
    TestValidator.equals(
      "nonpublic GDShader doc reports unsupported host",
      unsupported.diagnostics.map((item): string => item.code),
      ["unsupported-annotation-host"],
    );
  }

  const edgeSource: string =
    "\uFEFF" +
    dedent`
      /// BOM uniform header.
      /// @evidence docs/spec.md#bom Covers BOM uniform.
      uniform float bom_val = 1.0;

      /** @internal Withdraws overloaded helper family. */
      float legacy_mix(float x) { return x; }
      vec2 legacy_mix(vec2 x) { return x; }
    `;
  const edgeInventory: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create("shaders/edge.gdshader", edgeSource),
  );
  TestValidator.equals(
    "BOM GDShader doc target",
    edgeInventory.declarations.map(
      (item: IEvidenceDeclaration): string => item.target,
    ),
    ["docs/spec.md#bom"],
  );
  TestValidator.equals(
    "edge GDShader inventory has no diagnostics",
    edgeInventory.diagnostics,
    [],
  );
  const edgeGraph: EvidenceInventory = new EvidenceInventory([edgeInventory]);
  TestValidator.equals(
    "withdrawal on one overload hides overload family",
    edgeGraph.resolve(
      { file: "/project/shaders/edge.gdshader", segments: ["legacy_mix"] },
      edgeInventory.units.map((unit: IEvidenceUnit): string => unit.id),
    ).status,
    "hidden",
  );
}

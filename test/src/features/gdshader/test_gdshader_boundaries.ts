import { EvidenceGdshaderAdapter } from "@wrtnlabs/evidence";
import type { IEvidenceInventory } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Rejects preprocessor-dependent, conflicting, malformed, and unreadable
 * GDShader inputs as incomplete analyses.
 *
 * 1. Analyze conditional preprocessing outside include guards, nested guards,
 *    `#undef`, `#pragma`, duplicate non-function names, kind conflicts, and
 *    syntax errors, requiring `complete: false` and the specific diagnostic.
 * 2. Analyze an accepted whole-file `#ifndef` guard with `#define` constants and
 *    `#include`, requiring clean completeness.
 * 3. Reject uppercase `.GDSHADER` extensions and unreadable source snapshots.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceGdshaderAdapter on preprocessor, conflict, malformed, accepted-guard, wrong-extension, and unreadable inputs and asserts completeness and diagnostic codes.
 * @evidence contracts/testing.md#independent-expectations Expected diagnostic codes and accepted guard forms match the documented GDShader adapter boundary.
 * @evidence contracts/testing.md#distinguishing-cases Covers conditional preprocessing, #undef, #pragma, duplicate uniform/struct, function-vs-uniform collision, syntax failure, valid include guard, wrong extension case, and source failure.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdshader_boundaries is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdshader_boundaries(): Promise<void> {
  const adapter: EvidenceGdshaderAdapter = new EvidenceGdshaderAdapter();
  const cases: Map<string, string> = new Map<string, string>([
    [
      dedent`
        shader_type canvas_item;
        #ifdef FEATURE
        uniform float strength;
        #endif
      `,
      "gdshader-preprocessor-conditional",
    ],
    [
      dedent`
        #ifndef GUARD
        #define GUARD
        #ifdef INNER
        uniform float x;
        #endif
        #endif
      `,
      "gdshader-preprocessor-conditional",
    ],
    [
      dedent`
        shader_type canvas_item;
        #undef FEATURE
      `,
      "gdshader-preprocessor-directive",
    ],
    [
      dedent`
        shader_type canvas_item;
        #pragma disable_preprocessor
      `,
      "gdshader-preprocessor-directive",
    ],
    [
      dedent`
        shader_type canvas_item;
        uniform float dup;
        uniform float dup;
      `,
      "gdshader-declaration-conflict",
    ],
    [
      dedent`
        shader_type canvas_item;
        uniform float clash;
        void clash() {}
      `,
      "gdshader-declaration-conflict",
    ],
    ["shader_type canvas_item;\nvoid broken( {\n", "gdshader-parse-incomplete"],
    [
      "shader_type canvas_item;\nuniform float[4] arr;\n",
      "gdshader-parse-incomplete",
    ],
    ["shader_type canvas_item;\nMACRO_CALL();\n", "gdshader-declaration-form"],
  ]);

  for (const [content, code] of cases) {
    const inventory: IEvidenceInventory = await adapter.analyze(
      EvidenceTestSourceSnapshot.create("shaders/boundary.gdshader", content),
    );
    TestValidator.equals(`incomplete ${code}`, inventory.complete, false);
    TestValidator.predicate(
      `actionable ${code}`,
      inventory.diagnostics.some(
        (diagnostic): boolean =>
          diagnostic.code === code && diagnostic.repair !== undefined,
      ),
    );
  }

  const guarded: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "shaders/common.gdshaderinc",
      dedent`
        #ifndef COMMON_H
        #define COMMON_H
        #include "res://shaders/math.gdshaderinc"
        #define PI_APPROX 3.14
        ;
        uniform float scale = 1.0;
        #endif
      `,
    ),
  );
  TestValidator.equals(
    "whole-file include guard stays clean",
    guarded.diagnostics,
    [],
  );
  TestValidator.equals(
    "whole-file include guard is complete",
    guarded.complete,
    true,
  );

  const extension: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(
      "shaders/wrong.GDSHADER",
      "shader_type canvas_item;\nvoid fragment() {}\n",
    ),
  );
  TestValidator.equals(
    "case-sensitive extension failure",
    extension.complete,
    false,
  );
  TestValidator.predicate(
    "reports gdshader-unsupported-extension",
    extension.diagnostics.some(
      (item): boolean => item.code === "gdshader-unsupported-extension",
    ),
  );

  const failed: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.fail(
      EvidenceTestSourceSnapshot.create("shaders/unavailable.gdshader", ""),
      {
        code: "path-unreadable",
        path: "/project/shaders/unavailable.gdshader",
        message: "Unavailable",
      },
    ),
  );
  TestValidator.equals(
    "unreadable snapshot stays incomplete",
    failed.complete,
    false,
  );
}

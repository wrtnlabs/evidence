import { EvidenceGdscriptAdapter } from "@wrtnlabs/evidence";
import type { IEvidenceInventory } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Rejects unsupported, conflicting, malformed, and unreadable GDScript inputs
 * as incomplete analyses.
 *
 * Invalid script structure and extension mismatches must emit actionable error
 * diagnostics rather than silently reducing the public surface.
 *
 * 1. Analyze duplicate `class_name`, duplicate member names, top-level executable
 *    code, and syntax errors, requiring `complete: false` and the specific
 *    diagnostic code.
 * 2. Analyze valid GDScript idioms (`preload`, `extends`, `#region`, `@tool`,
 *    `@export_group`) and require clean completeness.
 * 3. Reject uppercase `.GD` extensions and unreadable source snapshots.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceGdscriptAdapter on boundary, accepted, wrong-extension, and unreadable inputs and asserts completeness and diagnostic codes.
 * @evidence contracts/testing.md#independent-expectations Expected diagnostic codes and accepted forms come from the documented GDScript adapter boundary.
 * @evidence contracts/testing.md#distinguishing-cases Covers duplicate class_name, duplicate members, executable top-level statements, malformed syntax, valid Godot idioms, wrong extension case, and source failure.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdscript_boundaries is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdscript_boundaries(): Promise<void> {
  const adapter: EvidenceGdscriptAdapter = new EvidenceGdscriptAdapter();
  const cases: Map<string, string> = new Map<string, string>([
    [
      dedent`
        class_name First
        class_name Second
      `,
      "gdscript-duplicate-class-name",
    ],
    [
      dedent`
        class_name Conflict
        var same: int = 1
        func same() -> void:
        	pass
      `,
      "gdscript-declaration-conflict",
    ],
    ["print(1)\n", "gdscript-declaration-form"],
    ["func broken(:\n\tpass\n", "gdscript-parse-incomplete"],
  ]);

  for (const [content, code] of cases) {
    const inventory: IEvidenceInventory = await adapter.analyze(
      EvidenceTestSourceSnapshot.create("src/boundary.gd", content),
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

  const accepted: string = dedent`
    @tool
    @icon("res://icon.svg")
    class_name Accepted
    extends Node

    #region Combat
    @export_group("Stats")
    const HELPER := preload("res://helper.gd")
    @onready var timer: Node = $Timer
    #endregion

    func ping() -> void:
    	pass
  `;
  const clean: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create("src/accepted.gd", accepted),
  );
  TestValidator.equals(
    "valid GDScript idioms stay clean",
    clean.diagnostics,
    [],
  );
  TestValidator.equals(
    "valid GDScript idioms are complete",
    clean.complete,
    true,
  );

  const extension: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create("src/wrong.GD", "var value: int = 1\n"),
  );
  TestValidator.equals(
    "case-sensitive extension failure",
    extension.complete,
    false,
  );
  TestValidator.predicate(
    "reports gdscript-unsupported-extension",
    extension.diagnostics.some(
      (item): boolean => item.code === "gdscript-unsupported-extension",
    ),
  );

  const failed: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.fail(
      EvidenceTestSourceSnapshot.create("src/unavailable.gd", ""),
      {
        code: "path-unreadable",
        path: "/project/src/unavailable.gd",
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

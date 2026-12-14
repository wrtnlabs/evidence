import {
  EvidenceAccessor,
  EvidenceGdscriptAdapter,
  EvidenceInventory,
} from "@wrtnlabs/evidence";
import type { IEvidenceInventory, IEvidenceUnit } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Extracts GDScript units across named scripts, unnamed scripts, inner classes,
 * enums, signals, and underscore-private boundaries.
 *
 * Top-level members belong to `class_name` when present or directly to the file
 * otherwise, while underscore-prefixed declarations and lifecycle hooks stay
 * excluded from the public surface.
 *
 * 1. Analyze a named script with inner classes, named and anonymous enums,
 *    variables, constants, signals, functions, and private members alongside an
 *    unnamed utility script and a second file reusing the same class name.
 * 2. Require exact published symbol identities, parent links, and exclusion of
 *    underscore members and private inner-class descendants.
 * 3. Require distinct unit identities for same-named classes in separate files.
 *
 * @evidence contracts/testing.md#behavioral-verification Analyzes named, unnamed, and duplicate-named GDScript files and asserts published units, parent ownership, resolution, and private exclusions.
 * @evidence contracts/testing.md#independent-expectations Expected identities and exclusions follow the documented GDScript public-surface contract.
 * @evidence contracts/testing.md#distinguishing-cases Covers class_name rooting, unnamed file-level declarations, inner classes, named and anonymous enums, signals, constants, static functions, private underscore filtering, and multi-file separation.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdscript_units is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdscript_units(): Promise<void> {
  const inventory: IEvidenceInventory =
    await new EvidenceGdscriptAdapter().analyze(
      EvidenceTestSourceSnapshot.combine([
        EvidenceTestSourceSnapshot.create(
          "src/player.gd",
          dedent`
            @tool
            class_name Player extends CharacterBody2D

            @export
            var max_hp: int = 100
            var _current_hp: int = 100
            const BASE_SPEED := 240.0
            const _INTERNAL := 1
            signal damaged(amount: int)
            signal _debug_ping

            enum State { IDLE, RUN, _HIDDEN_STATE }
            enum { FLAG_A, _FLAG_PRIVATE }

            func take_damage(amount: int) -> void:
            	_current_hp -= amount

            static func create_default() -> Player:
            	return Player.new()

            func _ready() -> void:
            	pass

            func _init() -> void:
            	pass

            class Inventory:
            	var capacity: int = 10
            	var _slots: Array = []
            	func add_item(id: String) -> void:
            		pass

            class _PrivateHelper:
            	var exposed_inside_private: int = 1
          `,
          ["src/player.gd", "alias/player.gd"],
        ),
        EvidenceTestSourceSnapshot.create(
          "src/utils.gd",
          dedent`
            extends RefCounted

            const VERSION := 1
            func clamp_hp(value: int) -> int:
            	return max(0, value)
            func _helper() -> void:
            	pass
          `,
        ),
        EvidenceTestSourceSnapshot.create(
          "other/player.gd",
          dedent`
            class_name Player
            var tag: String = "other"
          `,
        ),
      ]),
    );

  TestValidator.equals(
    "complete GDScript inventory",
    inventory.diagnostics,
    [],
  );
  TestValidator.equals(
    "exact GDScript units and identities",
    inventory.units
      .map(
        (unit: IEvidenceUnit): string =>
          `${unit.symbol}:${EvidenceAccessor.format(unit.identity)}`,
      )
      .sort((left: string, right: string): number => left.localeCompare(right)),
    [
      "type:Player",
      "property:Player.max_hp",
      "property:Player.BASE_SPEED",
      "property:Player.damaged",
      "type:Player.State",
      "property:Player.State.IDLE",
      "property:Player.State.RUN",
      "property:Player.FLAG_A",
      "function:Player.take_damage",
      "function:Player.create_default",
      "type:Player.Inventory",
      "property:Player.Inventory.capacity",
      "function:Player.Inventory.add_item",
      "property:VERSION",
      "function:clamp_hp",
      "type:Player",
      "property:Player.tag",
    ].sort((left: string, right: string): number => left.localeCompare(right)),
  );

  const graph: EvidenceInventory = new EvidenceInventory([inventory]);
  const selected: string[] = inventory.units.map(
    (unit: IEvidenceUnit): string => unit.id,
  );
  TestValidator.equals(
    "alias path resolves class member",
    graph.resolve(
      { file: "/project/alias/player.gd", segments: ["Player", "take_damage"] },
      selected,
    ).status,
    "resolved",
  );
  TestValidator.equals(
    "unnamed script exposes top-level function directly",
    graph.resolve(
      { file: "/project/src/utils.gd", segments: ["clamp_hp"] },
      selected,
    ).status,
    "resolved",
  );
  for (const hidden of [
    ["Player", "_current_hp"],
    ["Player", "_ready"],
    ["Player", "_init"],
    ["Player", "_PrivateHelper"],
    ["Player", "_PrivateHelper", "exposed_inside_private"],
  ])
    TestValidator.equals(
      `private member stays hidden ${hidden.join(".")}`,
      graph.resolve(
        { file: "/project/src/player.gd", segments: hidden },
        selected,
      ).status,
      "missing",
    );

  TestValidator.equals(
    "separate files retain distinct Player unit identities",
    new Set<string>(
      inventory.units
        .filter((unit: IEvidenceUnit): boolean => unit.name === "Player")
        .map((unit: IEvidenceUnit): string => unit.id),
    ).size,
    2,
  );
}

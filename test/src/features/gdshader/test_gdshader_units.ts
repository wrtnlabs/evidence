import {
  EvidenceAccessor,
  EvidenceGdshaderAdapter,
  EvidenceInventory,
} from "@wrtnlabs/evidence";
import type { IEvidenceInventory, IEvidenceUnit } from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";

import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Extracts GDShader structs, fields, uniforms, constants, and overloaded
 * functions across `.gdshader` and include-guarded `.gdshaderinc` files.
 *
 * Stage-internal `varying` variables and function-local declarations stay
 * excluded, while same-name function overloads merge into one unit holding
 * every overload site.
 *
 * 1. Analyze a `.gdshader` file with uniforms (`global`, `instance`, array),
 *    comma-separated constants, a struct with array and multi-declarator
 *    fields, overloaded functions, `varying`, and `#include` alongside a
 *    guarded `.gdshaderinc` header.
 * 2. Require exact published units, struct parent links, merged overload sites,
 *    and exclusion of `varying` and local variables.
 *
 * @evidence contracts/testing.md#behavioral-verification Analyzes .gdshader and guarded .gdshaderinc files and asserts units, overload site merging, parent ownership, and exclusions.
 * @evidence contracts/testing.md#independent-expectations Expected units, sites, and exclusions follow the documented GDShader public-surface contract.
 * @evidence contracts/testing.md#distinguishing-cases Covers global/instance/array uniforms, comma-separated consts, struct array fields, function overloads, whole-file include guards, varying exclusion, and local variable exclusion.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdshader_units is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdshader_units(): Promise<void> {
  const inventory: IEvidenceInventory =
    await new EvidenceGdshaderAdapter().analyze(
      EvidenceTestSourceSnapshot.combine([
        EvidenceTestSourceSnapshot.create(
          "shaders/flash.gdshader",
          dedent`
            shader_type canvas_item;
            render_mode blend_mix, unshaded;

            #include "res://shaders/common.gdshaderinc"

            group_uniforms Effect;
            uniform vec4 flash_color : source_color = vec4(1.0);
            global uniform float global_time;
            instance uniform float weights[4];

            const float MIN_MIX = 0.0, MAX_MIX = 1.0;
            varying vec3 world_pos;

            struct Surface {
                vec4 albedo;
                float rough, metallic;
                vec4 samples[2];
            };

            float remap(float value) {
                float local_only = value * 2.0;
                return local_only;
            }

            vec3 remap(vec3 value) {
                return value * 2.0;
            }

            void fragment() {
                COLOR = flash_color;
            }
          `,
          ["shaders/flash.gdshader", "alias/flash.gdshader"],
        ),
        EvidenceTestSourceSnapshot.create(
          "shaders/common.gdshaderinc",
          dedent`
            #ifndef COMMON_INC
            #define COMMON_INC
            const int VERSION = 1;
            float helper(float x) {
                return x;
            }
            #endif
          `,
        ),
      ]),
    );

  TestValidator.equals(
    "complete GDShader inventory",
    inventory.diagnostics,
    [],
  );
  TestValidator.equals(
    "exact GDShader units and identities",
    inventory.units
      .map(
        (unit: IEvidenceUnit): string =>
          `${unit.symbol}:${EvidenceAccessor.format(unit.identity)}`,
      )
      .sort((left: string, right: string): number => left.localeCompare(right)),
    [
      "property:flash_color",
      "property:global_time",
      "property:weights",
      "property:MIN_MIX",
      "property:MAX_MIX",
      "type:Surface",
      "property:Surface.albedo",
      "property:Surface.rough",
      "property:Surface.metallic",
      "property:Surface.samples",
      "function:remap",
      "function:fragment",
      "property:VERSION",
      "function:helper",
    ].sort((left: string, right: string): number => left.localeCompare(right)),
  );

  const remap: IEvidenceUnit | undefined = inventory.units.find(
    (unit: IEvidenceUnit): boolean => unit.name === "remap",
  );
  if (remap === undefined) throw new Error("Missing overloaded remap unit.");
  TestValidator.equals(
    "function overloads merge sites onto one unit",
    remap.sites.length,
    2,
  );

  const surface: IEvidenceUnit | undefined = inventory.units.find(
    (unit: IEvidenceUnit): boolean => unit.name === "Surface",
  );
  if (surface === undefined) throw new Error("Missing Surface struct unit.");
  TestValidator.equals(
    "struct fields point to Surface parent",
    inventory.units
      .filter((unit: IEvidenceUnit): boolean => unit.parentId === surface.id)
      .map((unit: IEvidenceUnit): string => unit.name)
      .sort((left: string, right: string): number => left.localeCompare(right)),
    ["albedo", "metallic", "rough", "samples"],
  );

  const graph: EvidenceInventory = new EvidenceInventory([inventory]);
  const selected: string[] = inventory.units.map(
    (unit: IEvidenceUnit): string => unit.id,
  );
  TestValidator.equals(
    "alias path resolves uniform",
    graph.resolve(
      { file: "/project/alias/flash.gdshader", segments: ["flash_color"] },
      selected,
    ).status,
    "resolved",
  );
  TestValidator.equals(
    "guarded include header exposes helper",
    graph.resolve(
      { file: "/project/shaders/common.gdshaderinc", segments: ["helper"] },
      selected,
    ).status,
    "resolved",
  );
  for (const hidden of ["world_pos", "local_only"])
    TestValidator.equals(
      `internal ${hidden} stays absent`,
      graph.resolve(
        { file: "/project/shaders/flash.gdshader", segments: [hidden] },
        selected,
      ).status,
      "missing",
    );
}

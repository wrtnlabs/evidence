import {
  EvidenceGdshaderAdapter,
  EvidenceParser,
  EvidenceTreeSitterAssetScope,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceInventory,
  IEvidenceGrammar,
  IEvidenceSourceSnapshot,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";

import { EvidenceTestFileSystem } from "../../internal/EvidenceTestFileSystem";
import { EvidenceTestParserAssets } from "../../internal/EvidenceTestParserAssets";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Acquires GDShader's pinned WASM grammar cold and reuses it offline.
 *
 * The adapter must fetch only its own pinned grammar URL on a cold cache and
 * reproduce an identical inventory offline once warmed.
 *
 * 1. Analyze a GDShader snapshot with a recording cold fetch handler.
 * 2. Require a complete inventory and only the pinned GDShader WASM request.
 * 3. Re-run the same analysis with a throwing offline handler and require
 *    identical output.
 *
 * @evidence contracts/testing.md#behavioral-verification Runs EvidenceGdshaderAdapter cold while recording asset fetches, then offline, asserting completeness, requested URLs, and equal inventories.
 * @evidence contracts/testing.md#independent-expectations Only the pinned gdshader WASM URL may be fetched; the offline result must equal the cold result.
 * @evidence contracts/testing.md#distinguishing-cases Covers cold grammar acquisition and warm offline reuse for gdshader.
 * @evidence contracts/testing.md#execution-ownership The exported test_gdshader_acquisition is discovered by DynamicExecutor under test/src/features and runs in-process without spawning a CLI or installing packages.
 */
export async function test_gdshader_acquisition(): Promise<void> {
  const parser: EvidenceParser = new EvidenceParser();
  const grammars: IEvidenceGrammar[] = await parser.grammars();
  await parser.close();
  const grammar: IEvidenceGrammar | undefined = grammars.find(
    (item: IEvidenceGrammar): boolean => item.id === "gdshader",
  );
  if (grammar === undefined)
    throw new Error("Missing pinned GDShader grammar.");
  const bytes: Uint8Array = await EvidenceTestParserAssets.bytes(grammar);
  const requests: string[] = [];
  async function fetchGrammar(
    input: string | URL | Request,
  ): Promise<Response> {
    const url: string = input instanceof Request ? input.url : String(input);
    requests.push(url);
    return new Response(Uint8Array.from(bytes));
  }
  async function offline(): Promise<Response> {
    throw new Error("The warm GDShader analysis must use its verified cache.");
  }
  await EvidenceTestFileSystem.experiment(
    "gdshader-acquisition",
    {},
    async (cacheDirectory: string): Promise<void> => {
      const snapshot: IEvidenceSourceSnapshot =
        EvidenceTestSourceSnapshot.create(
          "src/flash.gdshader",
          "shader_type canvas_item;\nuniform float strength = 0.0;\nvoid fragment() {}\n",
        );
      const cold: IEvidenceInventory = await EvidenceTreeSitterAssetScope.run(
        { cacheDirectory, fetch: fetchGrammar },
        async (): Promise<IEvidenceInventory> =>
          new EvidenceGdshaderAdapter().analyze(snapshot),
      );
      const warm: IEvidenceInventory = await EvidenceTreeSitterAssetScope.run(
        { cacheDirectory, fetch: offline },
        async (): Promise<IEvidenceInventory> =>
          new EvidenceGdshaderAdapter().analyze(snapshot),
      );

      TestValidator.equals(
        "cold GDShader analysis is complete",
        cold.complete,
        true,
      );
      TestValidator.equals("cold selected variant only", requests, [
        grammar.wasm.url,
      ]);
      TestValidator.equals("warm offline inventory equivalence", warm, cold);
    },
  );
}

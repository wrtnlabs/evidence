import {
  EvidenceBloodAdapter,
  EvidenceInventory,
  EvidenceAccessor,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceInventory,
  IEvidencePopulation,
  IEvidenceUnit,
  IEvidenceDiagnostic,
  IEvidenceHost,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";
import { dedent } from "@typia/utils";
import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Resolves public Blood members across namespace changes and forward
 * references.
 *
 * A declaration's spelling determines its address even when the owner appears
 * later. Only declarations on the public surface need hosts.
 *
 * 1. Declare a dotted method before its generic struct and add an implementation,
 *    a trait, an enum, a service, a layer, a bundle, a constant and a type
 *    alias.
 * 2. Switch namespaces and reopen the first one. Require distinct addresses for
 *    the two structs and one aggregate for the reopened namespace.
 * 3. Check private names, layer state, test bodies and inherited withdrawals
 *    through the selected population. Reject duplicate public names.
 *
 * @evidence contracts/testing.md#behavioral-verification Selects real Blood units, checks exact symbol paths and host ownership, resolves an aggregate and verifies failures on conflicting declarations.
 * @evidence contracts/testing.md#independent-expectations The expected list follows the explicit public names in each namespace and the separate impl address of the trait method.
 * @evidence contracts/testing.md#distinguishing-cases Contrasts public and private fields, forward owners, repeat names under distinct namespaces, reopening, local state and duplicate declarations. Certification covers parse failures.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor discovers this test and the adapter reads in-memory snapshots through the shared parser scope.
 */
export async function test_blood_surface(): Promise<void> {
  function compare(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const adapter: EvidenceBloodAdapter = new EvidenceBloodAdapter();
  const file: string = "src/shop.blood";
  const source: string = dedent`
    namespace shop.cart
    pub fn Line.total(l: Line<i32>) -> i32 { l.qty }
    pub struct Line<T> { qty: T, priv secret: str }
    priv struct Hidden { id: i32 }
    priv fn helper() {}
    enum Status { Open, Paid { at: u64 }, priv Removed }
    trait Show { fn show(x: Self) -> str }
    impl Show for Line<i32> { fn show(x: Line<i32>) -> str { "line" } }
    impl api . r#type<i32> for i32 { fn apply() {} }
    priv impl<T> Show for [T] { fn show() {} }
    service Clock { fn now() -> u64 }
    layer Fake: Clock { let tick = 1 fn now() -> u64 { 1 } }
    bundle App = { Clock }
    type Id = u64
    test "checkout" { }
    namespace other
    struct Line { r#type: i32 }
    /// @hidden No longer supported.
    struct Retired { old: i32 }
    namespace shop.cart
    const Limit: i32 = 5
  `;
  const inventory: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(file, source),
  );
  TestValidator.equals("complete inventory", inventory.complete, true);
  TestValidator.equals("no findings", inventory.diagnostics, []);
  const index: EvidenceInventory = new EvidenceInventory([inventory]);
  const ids: string[] = inventory.units.map(
    (unit: IEvidenceUnit): string => unit.id,
  );
  const visible: IEvidencePopulation = index.select(ids);
  const expected: string[] = [
    "function:shop.cart.Line.total",
    "type:shop.cart.Line",
    "property:shop.cart.Line.qty",
    "type:shop.cart.Status",
    "property:shop.cart.Status.Open",
    "property:shop.cart.Status.Paid",
    "property:shop.cart.Status.Paid.at",
    "type:shop.cart.Show",
    "function:shop.cart.Show.show",
    'function:shop.cart.Line["impl Show"].show',
    'function:shop.cart.i32["impl api.type"].apply',
    "type:shop.cart.Clock",
    "function:shop.cart.Clock.now",
    "type:shop.cart.Fake",
    "function:shop.cart.Fake.now",
    "type:shop.cart.App",
    "type:shop.cart.Id",
    "type:other.Line",
    "property:other.Line.type",
    "property:shop.cart.Limit",
  ];
  TestValidator.equals(
    "public paths",
    visible.units
      .map(
        (unit: IEvidenceUnit): string =>
          `${unit.symbol}:${EvidenceAccessor.format(unit.identity)}`,
      )
      .sort(compare),
    expected.sort(compare),
  );
  TestValidator.equals(
    "one host per public declaration",
    inventory.hosts
      .flatMap((host: IEvidenceHost): string[] => host.unitIds)
      .sort(compare),
    visible.units.map((unit: IEvidenceUnit): string => unit.id).sort(compare),
  );
  const line: IEvidenceUnit | undefined = visible.units.find(
    (unit: IEvidenceUnit): boolean =>
      unit.identity.join(".") === "shop.cart.Line",
  );
  if (line === undefined) throw new Error("Missing Line.");
  TestValidator.equals(
    "forward method owner",
    visible.units.find((unit: IEvidenceUnit): boolean => unit.name === "total")
      ?.parentId,
    line.id,
  );
  TestValidator.equals(
    "reopened namespace sites",
    index
      .resolve({ file: "/project/" + file, segments: ["shop", "cart"] }, ids)
      .units.map((unit: IEvidenceUnit): number => unit.sites.length),
    [2],
  );
  const conflict: IEvidenceInventory = await adapter.analyze(
    EvidenceTestSourceSnapshot.create(file, "fn run() {}\nfn run() {}\n"),
  );
  TestValidator.equals("conflict is incomplete", conflict.complete, false);
  TestValidator.equals(
    "conflicting declarations",
    conflict.diagnostics
      .map((entry: IEvidenceDiagnostic): string => entry.code)
      .sort(compare),
    ["blood-declaration-conflict", "inventory-incomplete"],
  );
}

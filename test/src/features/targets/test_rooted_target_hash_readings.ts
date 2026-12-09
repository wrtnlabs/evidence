import {
  EvidenceMarkdownAdapter,
  EvidenceTargetResolver,
} from "@wrtnlabs/evidence";
import type {
  IEvidenceHost,
  IEvidenceInventory,
  IEvidenceSourceRange,
  IEvidenceTargetResolution,
  IEvidenceTargetStatement,
  IEvidenceUnit,
  IEvidenceUnitSite,
} from "@wrtnlabs/evidence";
import { TestValidator } from "@nestia/e2e";

import { EvidenceTestSourceSnapshot } from "../../internal/EvidenceTestSourceSnapshot";

/**
 * Resolves both readings of a Markdown target whose path may contain `#`.
 *
 * A rooted target is read as a whole file path and, after its last `#`, as a
 * file plus one anchor. Only the selected population tells them apart, so the
 * resolver keeps every reading whose file is selected, reports a collision as
 * ambiguous, and keeps the malformed repair when no reading names a file.
 *
 * 1. Analyze one Markdown reference with `docs/c#guide.md`, whose suffix
 *    `guide.md` is a valid anchor spelling, the colliding pair `docs/x.md` with
 *    anchor `y` and `docs/x.md#y`, and the root-level `#intro.md`.
 * 2. Resolve the whole-path and anchor readings:
 *
 *    - `docs/c#guide.md` is its file unit and `docs/c#guide.md#setup` its heading.
 *    - `#intro.md` is its file unit though its anchor reading has no file, and
 *         `#intro.md#intro` is its heading.
 *    - `docs/x.md` without `#` stays its own file unit.
 * 3. Require `docs/x.md#y` to be ambiguous between the file unit of `docs/x.md#y`
 *    and the `y` heading of `docs/x.md`.
 * 4. Require the negatives:
 *
 *    - `docs/c#guide.md#missing` is a missing member.
 *    - `docs/c` is a missing file.
 *    - `docs/c#guide.md#` and `#missing.md` are malformed because neither reading
 *         names a selected file.
 *
 * @evidence contracts/testing.md#behavioral-verification Resolves Markdown targets through EvidenceTargetResolver against an analyzed inventory and asserts statuses and unit IDs; a first-'#' split, a preferred reading, or a lost repair each fails an assertion.
 * @evidence contracts/testing.md#independent-expectations Expectations follow the README rule that the anchor follows the last '#', a whole selected file is cited as a file, a target naming both is ambiguous, and malformed spellings stay malformed; unit identities come from the fixture's own files and headings.
 * @evidence contracts/testing.md#distinguishing-cases Covers a suffix that is also a valid anchor, a root-level path starting with '#', a path without '#', a file-and-anchor collision, a missing anchor, a missing prefix file, a trailing '#' and an empty segment file; CLI round trips, CSV rows and evidence-file owners belong to test_rooted_target_hash_paths.
 * @evidence contracts/testing.md#execution-ownership DynamicExecutor discovers the exported test_rooted_target_hash_readings under test/src/features, and it calls the maintained Markdown adapter and resolver in-process with an attached command-style host; it installs no consumer, packs nothing and spawns no CLI.
 */
export async function test_rooted_target_hash_readings(): Promise<void> {
  const reference: IEvidenceInventory =
    await new EvidenceMarkdownAdapter().analyze(
      EvidenceTestSourceSnapshot.combine([
        EvidenceTestSourceSnapshot.create("docs/c#guide.md", "## Setup\n"),
        EvidenceTestSourceSnapshot.create("docs/x.md", "## Y {#y}\n"),
        EvidenceTestSourceSnapshot.create("docs/x.md#y", "Collides.\n"),
        EvidenceTestSourceSnapshot.create("#intro.md", "## Intro\n"),
      ]),
    );
  const resolver: EvidenceTargetResolver = new EvidenceTargetResolver([
    reference,
  ]);
  const ids: string[] = reference.units.map(
    (unit: IEvidenceUnit): string => unit.id,
  );
  const range: IEvidenceSourceRange = {
    start: { offset: 0, line: 1, column: 1 },
    end: { offset: 0, line: 1, column: 1 },
  };
  const host: IEvidenceHost = {
    id: "fixture:host",
    file: "/project/src/claim.ts",
    origins: ["/project/src/claim.ts"],
    range,
    unitIds: [],
    attachment: "attached",
  };
  function unit(file: string, name: string): string {
    const found: IEvidenceUnit | undefined = reference.units.find(
      (candidate: IEvidenceUnit): boolean =>
        candidate.name === name &&
        candidate.sites.some(
          (site: IEvidenceUnitSite): boolean =>
            site.file === `/project/${file}`,
        ),
    );
    if (found === undefined) throw new Error(`Missing unit ${file} ${name}`);
    return found.id;
  }
  function order(left: string, right: string): number {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  async function outcome(target: string): Promise<[string, string[]]> {
    const statement: IEvidenceTargetStatement = {
      target,
      hostId: host.id,
      location: { file: host.file, range },
    };
    const result: IEvidenceTargetResolution = await resolver.resolve(
      statement,
      host,
      ids,
    );
    return [
      result.status,
      result.units.map((entry: IEvidenceUnit): string => entry.id).sort(order),
    ];
  }

  TestValidator.equals(
    "whole path with an anchor-like suffix",
    await outcome("docs/c#guide.md"),
    ["resolved", [unit("docs/c#guide.md", "docs/c#guide.md")]],
  );
  TestValidator.equals(
    "anchor after the last '#'",
    await outcome("docs/c#guide.md#setup"),
    ["resolved", [unit("docs/c#guide.md", "Setup")]],
  );
  TestValidator.equals(
    "root path starting with '#'",
    await outcome("#intro.md"),
    ["resolved", [unit("#intro.md", "#intro.md")]],
  );
  TestValidator.equals(
    "anchor of a root path starting with '#'",
    await outcome("#intro.md#intro"),
    ["resolved", [unit("#intro.md", "Intro")]],
  );
  TestValidator.equals("path without '#'", await outcome("docs/x.md"), [
    "resolved",
    [unit("docs/x.md", "docs/x.md")],
  ]);
  TestValidator.equals(
    "file and anchor collision",
    await outcome("docs/x.md#y"),
    [
      "ambiguous",
      [unit("docs/x.md#y", "docs/x.md#y"), unit("docs/x.md", "Y")].sort(order),
    ],
  );
  TestValidator.equals(
    "missing anchor",
    (await outcome("docs/c#guide.md#missing"))[0],
    "missing-member",
  );
  TestValidator.equals(
    "prefix before the first '#'",
    (await outcome("docs/c"))[0],
    "missing-file",
  );
  TestValidator.equals(
    "trailing '#'",
    (await outcome("docs/c#guide.md#"))[0],
    "malformed",
  );
  TestValidator.equals(
    "empty file before the only '#'",
    (await outcome("#missing.md"))[0],
    "malformed",
  );
}

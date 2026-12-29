# `@wrtnlabs/evidence`

![Evidence Graph: make every SKILL instruction 100% enforced](https://raw.githubusercontent.com/wrtnlabs/evidence/master/assets/og.jpg)

[![GitHub license](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/wrtnlabs/evidence/blob/master/LICENSE) [![npm version](https://img.shields.io/npm/v/@wrtnlabs/evidence.svg)](https://www.npmjs.com/package/@wrtnlabs/evidence) [![npm downloads](https://img.shields.io/npm/dm/@wrtnlabs/evidence.svg)](https://www.npmjs.com/package/@wrtnlabs/evidence) [![build](https://github.com/wrtnlabs/evidence/actions/workflows/build.yml/badge.svg)](https://github.com/wrtnlabs/evidence/actions/workflows/build.yml) [![test](https://github.com/wrtnlabs/evidence/actions/workflows/test.yml/badge.svg)](https://github.com/wrtnlabs/evidence/actions/workflows/test.yml)

Every rule, requirement, schema, and API becomes an obligation the check enforces.

- **100% coverage** of every requirement.
- **100% compliance** with every principle.
- **20+ languages**, plus Markdown, Swagger, and CSV/TSV ledgers.

Modern AI already writes code, documents, and fiction well. The remaining bottleneck is not creation but adherence: an agent can understand a specification, ignore one constraint, and still declare the work complete ([_The Compliance Gap_](https://arxiv.org/abs/2605.01771)).

Evidence makes the agent account for every instruction where the work is done, stating how the output satisfies it or why it does not apply. That single obligation turns compliance from a promise into a complete, reviewable graph.

```tsx
/**
 * @evidence docs/discount.md#coupon-stacking States the per-issuer stacking limit this section defines, in the buyer's words. (satisfied: true)
 * @evidence POST:/orders/{orderId}/coupons Explains the rejection this endpoint returns for an over-stacked coupon set. (satisfied: true)
 * @evidence ../hooks/useCouponStacking.ts#useCouponStacking Renders the limit this hook resolves. (satisfied: true)
 * @evidence .agents/skills/principles/SKILL.md#no-hard-coding Renders limits from props instead of branching on known issuer names. (satisfied: true)
 * @evidenceExclude .agents/skills/principles/SKILL.md#fix-root-causes No failure path exists in a pure renderer.
 */
export function CouponStackingNotice(props: IProps): JSX.Element;
```

`@evidence <target> <reason> (satisfied: true)` says that the declaration covers the target and explains why. `@evidenceExclude <target> <reason>` records why the target does not apply.

Leave one obligation unanswered and the check stops:

```bash
$ npx evidence
Evidence check complete.
Coverage: 4/5 units covered, 1 missing.

Missing acknowledgement:
  src/hooks/useCouponStacking.ts#useCouponStacking
```

The error list is the task list. The checker verifies that every required connection has an answer; reviewers judge whether each reason is true.

## 1. Spec-driven development

### 1.1. Getting started

```bash
npm install -D typescript ttsc @wrtnlabs/evidence
npx evidence init
npx evidence
```

Grammars download into memory on first use in each process. Replace the generated configuration as shown next.

### 1.2. Start with principles

Start with the rules already written in `AGENTS.md`, `CLAUDE.md`, or a skill file:

```markdown
## No hard coding {#no-hard-coding}
## Fix causes, not symptoms {#fix-root-causes}
## Do not build it before you need it {#yagni}
```

Replace the starter `evidence.config.ts` with one claim:

```ts
import type { IEvidenceConfig } from "@wrtnlabs/evidence";

export default {
  claims: [
    {
      name: "every function answers every engineering principle",
      type: "typescript",
      files: ["src/**/*.ts"],
      symbol: "function",
      reference: {
        type: "markdown",
        files: [".agents/skills/principles/SKILL.md"],
        symbol: "h2",
        checklist: true,
      },
    },
  ],
} satisfies IEvidenceConfig;
```

A **claim** selects what must cite: every function under `src`. Its **reference** selects what must be cited: every H2 in the skill file. `checklist` makes every selected function answer every selected heading.

The first run turns every missing function-heading answer into an error. On an existing repository, that can be hundreds of errors: the real distance between the rule file and the code. Do not pay it down by hand. Put the loop in `AGENTS.md` so the agent works through the list:

```markdown
## Evidence

Run `npx evidence` before finishing any task. Every error names an obligation and its repair.
Do the work first, then document the evidence on the declaration that supplies it. Use a compact tag for a short reason or a heading for a longer explanation.
Never write a tag to silence an error. Never weaken `evidence.config.ts` to pass.
Use `npx evidence list` to find an address and `npx evidence inspect '<target>'` to see why one does not resolve.
```

The agent works through the list, fixing code wherever an honest answer cannot be written, and the check goes green:

```bash
$ npx evidence
Evidence check complete.
Coverage: 3/3 units covered, 0 missing.
```

Run the same command in CI; exit 1 means a violation, and exit 2 means incomplete analysis.

### 1.3. Ground code in requirements

Evidence links addresses across artifact types, so anything with an address can join the graph.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://ttsc.dev/evidence/documents-dark.svg">
  <img alt="Idea notes grounding Requirements and Specifications, which ground Implementation and Test" src="https://ttsc.dev/evidence/documents-light.svg">
</picture>

Each arrow is one claim. Requirements cite idea notes, so a dropped idea is caught before code exists. Tests cite requirements and implementation, so an untested feature never passes.

Whichever layer a human reviews last is the source of truth. The agent writes everything below it.

Two claims draw the bottom of the graph:

```ts
import type { IEvidenceConfig } from "@wrtnlabs/evidence";

export default {
  claims: [
    {
      name: "implementation",
      type: "typescript",
      files: ["src/**/*.ts"],
      symbol: "function",
      reference: { type: "markdown", files: ["docs/requirements.md"], symbol: "h2" },
    },
    {
      name: "tests",
      type: "typescript",
      files: ["test/**/*.ts"],
      symbol: "function",
      reference: {
        type: "typescript",
        files: ["src/**/*.ts"],
        symbol: "function",
        noEvidenceExclude: true,
      },
    },
  ],
} satisfies IEvidenceConfig;
```

Every requirement must be cited by a function under `src`. Every function under `src` must be cited by a test, with no exclusions. Start with one requirement:

```md
## Exact addition {#exact-addition}

Add prices without intermediate rounding.
```

With `add` and `test_add` still untagged, the first check reports two missing citations: `add` must cite the requirement, and `test_add` must cite `add`.

Add the reasons where the work is done. Markdown targets resolve from the reference root, which defaults to the config directory; programming targets resolve from the citing file:

```ts
/** @evidence docs/requirements.md#exact-addition Implements exact addition without intermediate rounding. (satisfied: true) */
export function add(left: number, right: number): number {
  return left + right;
}
```

```ts
/** @evidence ../src/calculator.ts#add Verifies exact addition through the public function. (satisfied: true) */
export function test_add(): void {
  if (add(1, 2) !== 3) throw new Error("Unexpected sum.");
}
```

```bash
$ npx evidence
Evidence check complete.
Coverage: 2/2 units covered, 0 missing.
```

One layer up, Markdown cites Markdown in HTML comments, so the rendered document stays clean:

```md
## Coupon stacking {#coupon-stacking}

<!-- @evidence ideas/2026-03-checkout.md#stacking-limit Turns the note's per-issuer idea into a testable limit. (satisfied: true) -->

A buyer may apply at most one coupon per issuer to one order.
```

### 1.4. Backend

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://ttsc.dev/evidence/backend-dark.svg">
  <img alt="Requirements and Specifications grounding DB schema, API operation, API schema and Test" src="https://ttsc.dev/evidence/backend-light.svg">
</picture>

The schema, API, and tests form one graph:

- Database models cite the documents behind them.
- API operations cite the models and documents they expose.
- Tests cite every operation, with no exclusions.

The citations stay native to each artifact: a Prisma `///` comment cites Markdown, a Swagger `description` cites `prisma:Order`, and a test cites `POST:/orders/{orderId}/coupons`.

### 1.5. Frontend

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://ttsc.dev/evidence/frontend-dark.svg">
  <img alt="Requirements and Specifications grounding Swagger, Hooks, Screens and Journeys" src="https://ttsc.dev/evidence/frontend-light.svg">
</picture>

A frontend graph can begin with a Swagger document published by another project:

- Hooks cite the operations they call.
- Screens cite the hooks they render.
- Journeys cite the screens they traverse.

"The API is wired up but there is no screen yet" stops being a green check.

### 1.6. Novels

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://ttsc.dev/evidence/novel-dark.svg">
  <img alt="Principles and Settings grounding Treatments, Scripts and Prose" src="https://ttsc.dev/evidence/novel-light.svg">
</picture>

The same graph governs prose. Every layer cites its principles and settings; scripts and prose cite treatments; prose cites the script it executes.

Editing a setting expires every review on it, so a revision leaves no stale scene behind.

### 1.7. Ledgers

Some projects keep their decisions in rows: a project ledger, a link registry, a requirement traceability matrix. A CSV or TSV reference makes every row an obligation addressed by its key, and a CSV or TSV claim lets every row answer one:

```ts
import type { IEvidenceConfig } from "@wrtnlabs/evidence";

export default {
  claims: [
    {
      name: "every decision cites the projects it changes",
      type: "markdown",
      files: ["decisions/*.md"],
      symbol: "file",
      reference: { type: "tsv", files: ["data/projects.tsv"], key: "id" },
    },
    {
      name: "every project names exactly one goal",
      type: "tsv",
      files: ["data/projects.tsv"],
      key: "id",
      evidenceColumn: "evidence",
      reference: {
        type: "markdown",
        files: ["context/goals.md"],
        symbol: "h2",
        singleEvidencePerSymbol: true,
      },
    },
  ],
} satisfies IEvidenceConfig;
```

```text
id	title	evidence
P3	Paid search	@evidence context/goals.md#growth Paid acquisition is this project's lever on growth. (satisfied: true)
```

```md
<!-- @evidence data/projects.tsv#P3 This decision reallocates the creative budget owned by P3. (satisfied: true) -->
```

The row's address is its key, so inserting, deleting, or reordering other rows changes no address.

## 2. Benchmark

![Coverage and token spend across all four subjects](https://raw.githubusercontent.com/samchon/ttsc/gh-pages/benchmark/png/evidence-summary.png)

Measured upstream on `@ttsc/evidence`, which shares this package's graph semantics: one agent built four applications twice with the same engine and model. Only the graph differed.

- **Plain:** coverage landed between 51.6% and 85.5%, while the repeated review loop consumed about 90% of all tokens.
- **Evidence:** every application reached 100%, and review judged the explicit tag list in one pass.

The [benchmark guide](https://ttsc.dev/docs/benchmark/evidence) breaks each run down by phase, and [`samchon/evidence-benchmark-results`](https://github.com/samchon/evidence-benchmark-results) keeps the raw sessions.

The walkthrough above is enough to start. Everything below is the reference.

## 3. Graph rules

A **claim** selects the hosts that must cite. Each **reference** selects the units those hosts must cover. Every claim/reference pair is an independent obligation: references never pool coverage, and a claim `name` only labels diagnostics.

A **unit** is one declaration, even when several public addresses expose it. A function exported from its own file and from a barrel remains one unit with two addresses.

### 3.1. Coverage

- `@evidence` covers its target and the target's selected descendants: a class covers its methods, a model its columns, a Markdown file its sections, a CSV or TSV file its rows, and a source or schema file such as `src/order.ts` each top-level declaration sited only in it, together with that declaration's members.
- `@evidenceExclude` covers the same way while recording that the target does not apply, so one tag on a file or owner retires everything beneath it. The two cannot overlap in one obligation.
- A declaration merged from several files, such as a C# partial class, belongs to no single file. Cite or exclude it through its own target.
- Source and schema file targets are specific to this package; `@ttsc/evidence` addresses only Markdown files.
- `noEvidenceExclude` refuses exclusions.
- `uniqueEvidence` allows at most one positive host per unit.
- `singleEvidencePerSymbol` requires every host, tagged or not, to cite exactly one unit.
- `evidenceExcludeCarriers` limits which claim files may carry exclusions.
- `checklist` (Markdown references) requires every host to answer every selected heading; `@evidenceExclude docs/rules.md <reason>` excuses one host from the whole file. It cannot combine with `uniqueEvidence` or `singleEvidencePerSymbol`.

### 3.2. Reviews

Set `requireReview: true` to require a matching review on the same host for the same target and current fingerprint.

```ts
/**
 * @evidence .agents/skills/principles/SKILL.md#no-hard-coding Looks the handler up in the registry it was handed and branches on no known name. (satisfied: true)
 * @evidenceReview .agents/skills/principles/SKILL.md#no-hard-coding #6385235 Searched the body for literal names and fixture values; found none.
 */
```

The fingerprint is seven hexadecimal characters over the cited unit and its subtree. Annotations and whitespace do not change it; content does, and the diagnostic then prints the new value:

```bash
ERROR [graph-missing-review] claim[0] 'every function answers every engineering principle' (typescript) -> reference[0] (markdown)
Location: /workspace/app/src/resolve.ts:4:4
Claim 1 ('every function answers every engineering principle') reference 1: @evidence for '.agents/skills/principles/SKILL.md#no-hard-coding' has no matching @evidenceReview; the current scope fingerprint is '#6385235'.
Repair: Add '@evidenceReview .agents/skills/principles/SKILL.md#no-hard-coding #6385235 <what you checked>' on the same semantic host.
```

Reviews never provide coverage. `@evidenceReview` pairs with `@evidence`; `@evidenceExcludeReview` pairs with `@evidenceExclude`. In Markdown, put review tags in HTML comments directly below the annotated heading so they share its semantic host. A fingerprint version upgrade expires every review once; re-review before updating the value. The checker handles omissions; humans handle falsehoods.

### 3.3. States

| State | Result |
| --- | --- |
| A claim selects no units | Inactive, not fabricated coverage. |
| A reference selects no units | `graph-empty-reference`; exit 1. |
| A unit has no valid acknowledgement | Missing coverage; exit 1. |
| A source is unreadable, partially parsed, or unresolved | The population is incomplete, derivative findings are suppressed; exit 2. |
| A claim is disabled or has effective severity `off` | Removed before loading. |

Incomplete analysis never passes as an empty population.

## 4. Configuration

`evidence.config.ts` exports one `IEvidenceConfig` with a `claims` array, an optional top-level `severity`, and an optional `report` setting. Severity defaults to `error`; claims inherit the top-level value, and references inherit their claim. The config is typechecked with the bundled TypeScript compiler, evaluated in a fresh process, and validated with `typia` before artifact sources are read. Compilation, module output, and result transport stay in memory. The evaluator has read-only filesystem access and cannot launch child processes; imported settings are reevaluated on each watch cycle.

Commands resolve configuration within the effective `--cwd` directory, preferring `evidence.config.ts`. An invalid, unreadable, directory or broken symlink at the preferred name remains an error; explicit paths never fall back. No-argument checker and loader APIs discover configuration in the current working directory. Roots remain relative to the selected physical configuration file. `init` defaults to creating `evidence.config.ts`.

`report: { unit, limit }` bounds the diagnostics `check` prints by default: `unit` keeps every diagnostic of the first `unit` units, and `limit` sets the page size. Both are positive integers, counts and exit code still cover the whole analysis, and the report states what it omitted. The `--unit` and `--limit` options override the configured values. Finite checks with an effective limit show page 1 unless `--page` selects another page.

### 4.1. Claim

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `type` | Artifact type | required | Selects the adapter: `typescript`, `rust`, `prisma`, `markdown`, `swagger`, `csv`, `tsv`, and every other certified type. |
| `files` | `string[]` | required | Ordered globs relative to `root`; `!` excludes, a later pattern reincludes. |
| `key` | `string \| string[]` | CSV and TSV: required | Header of the identity column, or headers of a composite key. |
| `evidenceColumn` | `string` | none | CSV and TSV only. Header of the column whose cells carry annotations. |
| `reference` | `IEvidenceReference \| IEvidenceReference[]` | required | One reference or an array of independent obligations. |
| `name` | `string` | none | Labels diagnostics without merging claims. |
| `severity` | `"error" \| "warning" \| "off"` | config, then `error` | `off` removes the claim; `warning` never fails the check. |
| `disabled` | `boolean` | `false` | Validates the shape but loads nothing. |
| `root` | `string` | config directory | Resolves claim globs; names one directory, not a glob. |
| `symbol` | Symbol or nonempty array | family default | Selects claim hosts. |
| `evidenceFiles` | `string[]` | none | Selects separate Markdown evidence documents with globs relative to the config directory. |
| `evidenceExcludeCarriers` | `string[]` | all selected files | Narrows exclusions to matching selected files. |

### 4.2. Reference

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `type` | Artifact type | required | Selects the referenced adapter independently of the claim. |
| `files` / `file` | `string[]` / `string` | required | Globs, or for a Swagger reference one local path or URL. |
| `key`, `evidenceColumn` | as for claims | CSV and TSV | Same column roles as a claim. When rows cite rows of the same ledger, repeat the claim's `evidenceColumn` so annotations stay out of row fingerprints. |
| `root` | `string` | config directory | Resolves reference files and Markdown, CSV, and TSV targets; names one directory, not a glob. |
| `symbol` | Symbol or nonempty array | family default | Selects the denominator. |
| `severity` | Evidence severity | claim | `off` removes the reference. |
| `noEvidenceExclude` | `boolean` | `false` | Exclusions fail and provide no coverage. |
| `uniqueEvidence` | `boolean` | `false` | At most one positive host per unit. |
| `singleEvidencePerSymbol` | `boolean` | `false` | Every host cites exactly one unit. |
| `requireReview` | `boolean` | `false` | Every acknowledgement needs a current review. |
| `requireSatisfied` | `boolean` | `true` | Every positive acknowledgement must explicitly report `satisfied: true`. |
| `checklist` | `boolean` | `false` | Markdown only. Every host answers every selected heading. |

### 4.3. Symbols

| Family | Symbols | Claim default | Reference default |
| --- | --- | --- | --- |
| Programming | `type`, `function`, `property` | all | `type`, or all when unavailable |
| Markdown | `file`, `h1`, `h2`, `h3`, `h4` | all | all |
| Database | `model`, `column`, `relation` | all | `model` |
| Swagger | `operation` | `operation` | `operation` |
| CSV, TSV | `row` | `row` | `row` |

`type` chooses the language before file selection: `.h` follows `c`, `cpp`, or `objc`; `.sql` follows the configured dialect. Roots resolve from the config file; globs are case-sensitive, and a bare `src` selects nothing.

## 5. Tags and targets

### 5.1. Annotations

```text
@evidence <target> <reason> (satisfied: true)
@evidenceExclude <target> <reason>
@evidenceReview <target> [#fingerprint] <description>
@evidenceExcludeReview <target> [#fingerprint] <description>
```

Tags live in documentation attached to selected hosts. A target is one whitespace-free token; the prose is required. `{@link Symbol}` is rejected: addresses are file-qualified. `@internal`, `@hidden`, and `@ignore` withdraw a declaration and its descendants.

For longer explanations, use an H2, H3, or H4 heading with the tag and target, followed by paragraphs, lists, and ordinary subheadings. Use the same syntax in Markdown and attached code documentation:

```ts
/**
 * ## @evidence docs/requirements.md#authentication
 *
 * Validates the token before accepting the request.
 *
 * ### Validation steps
 *
 * - Checks the signature with the configured key.
 * - Rejects expired tokens.
 * - satisfied: true
 *
 * ### @evidenceExclude docs/requirements.md#billing
 *
 * Billing belongs to an external service.
 */
```

In Markdown, write the same headings and body without the comment wrapper. Every tagged heading starts a new annotation, including nested headings. Its explanation ends at the next tag or an ordinary same-level or higher heading; untagged deeper headings remain part of the explanation. Targets must appear on the tagged heading and explanations must be nonempty. Code examples create no annotations. Exclusions, reviews, and `@link` accept the same heading form.

#### Recording satisfaction

Evidence checks each positive answer by default. Set `requireSatisfied: false` on a reference to skip this check.

Record `satisfied: true` only after verifying the whole requirement. Otherwise, explain the gap and what would resolve it, then record `satisfied: false`.

End an inline tag with `(satisfied: true)` or `(satisfied: false)`. This works in code documentation, Markdown HTML comments and other inline carriers.

```ts
/** @evidence docs/rules.md#refund Returns fees on partial refunds. (satisfied: true) */
export function checkout(amount: number, fee: number): number {
  return amount + fee;
}
```

```md
<!-- @evidence docs/rules.md#refund Refunds the fee. (satisfied: true) -->
```

For H2, H3 and H4 tags in documentation or separate evidence files, put `- satisfied: true` or `- satisfied: false` on the last nonblank line of the explanation.

```md
# src/checkout.ts#checkout

## @evidence docs/rules.md#receipt

The receipt still omits the fee. Include the fee in the receipt total.

- satisfied: false
```

Use exactly one marker and keep a nonempty reason. With `requireSatisfied` enabled, a missing marker, a malformed or repeated marker, and a false answer produce distinct diagnostics at the reference's severity. A false answer still counts as an acknowledgement. Another true answer or a current review cannot clear its finding. Exclusions and reviews need no marker. Use `noEvidenceExclude: true` to require positive answers throughout a checklist.

The checker records the author's assessment even when enforcement is off. In `inspect` and `graph` JSON, `declaration.satisfied` is a boolean for a valid marker, `null` for an invalid marker and absent when omitted. The checker cannot verify the truth of the assessment.

### 5.2. Evidence in separate files

Set `evidenceFiles` on a claim to keep evidence statements in separate Markdown documents. Its globs resolve from the physical `evidence.config.ts` directory, independently of the claim's `root`. Each document needs an H1 with the file-qualified address of a selected claim unit. For programming claims, write the path relative to the claim's `root` or the config directory. With `root: "src"`, both `# execute.ts#execute` and `# src/execute.ts#execute` can name the same function. If the two bases yield distinct units, the address is ambiguous. For other claims, use the config directory. Put H2, H3, or H4 `@evidence` or `@evidenceExclude` headings beneath that H1; the following text is the reason.

```ts
// evidence.config.ts
export default {
  claims: [{
    type: "typescript",
    files: ["src/**/*.ts"],
    evidenceFiles: ["evidence/**/*.md"],
    reference: { type: "markdown", files: ["docs/requirements.md"] },
  }],
};
```

```md
<!-- evidence/orders.md -->
# src/orders.ts#placeOrder

## @evidence docs/requirements.md#checkout

The order is checked before payment is requested.

- satisfied: true

## @evidenceExclude docs/requirements.md#refund

Refunds are issued by the billing service, not when an order is placed.
```

For a Markdown claim, the same structure names the selected heading instead of a code declaration:

```ts
// evidence.config.ts
export default {
  claims: [{
    type: "markdown",
    files: ["docs/guide.md"],
    symbol: "h2",
    evidenceFiles: ["evidence/guide.md"],
    reference: { type: "markdown", files: ["docs/requirements.md"], symbol: "h2" },
  }],
};
```

```md
<!-- evidence/guide.md -->
# docs/guide.md#pricing

## @evidence docs/requirements.md#pricing

The guide explains how the price is calculated.

- satisfied: true
```

For a CSV or TSV claim, the H1 names the row, such as `# data/projects.tsv#P3`; this suits ledgers written by batch jobs, where adding a prose column is impractical.

The H1 identifies the original code, Markdown, or row unit, so its statements count for that unit. It takes any address a native tag could cite, including namespace and module members such as `# src/billing.ts#Billing.Invoice.prototype.total`. An address-only scope, such as a TypeScript namespace or Rust module, hosts no evidence, so an H1 naming one reports `unsupported-host`. One document can contain H1 sections for several units or claims. Annotation targets keep their usual path bases: programming targets resolve from the evidence document, while Markdown targets resolve from the reference root. Native documentation and separate evidence can cover the same claim together; duplicate, conflict, and review policies apply to their combined statements. A separate exclusion follows the native rules: `noEvidenceExclude` refuses it, and `evidenceExcludeCarriers` matches the file of its H1 unit rather than the evidence document. When `requireReview` is enabled, place `@evidenceReview` or `@evidenceExcludeReview` in an HTML comment directly below its heading. No matching document, an unresolved H1, a statement outside an H1, or selecting one file as both a claim source and separate evidence makes the check incomplete.

### 5.3. Target addresses

| Target | Form |
| --- | --- |
| Programming | `<path>#<accessor>`, path from the citing file: `../calculator.ts#add` |
| Instance member | `SomeClass.prototype.member` in TypeScript, JavaScript, and Python; `SomeClass.member` in other languages; `Shop.Sale.self.find` for Ruby singletons |
| Literal segment | JSON-string brackets: `Namespace["member.with.dots"]`, ``Shop["Box`1"]``, `Sale["impl Service"].run`, `Widget["-send:to:"]` |
| Markdown | `docs/requirements.md#anchor` from the reference root; `{#anchor}` wins, otherwise the lowercased heading |
| CSV, TSV | `data/projects.tsv#P3` from the reference root; composite keys join with `:`, as in `data/links.csv#crm:sales`; the path alone cites every row |
| Prisma | `prisma:Sale`, `prisma:Sale.price`, no path |
| SQL and DBML | File-qualified: `schema.sql#app.item.id`; `evidence list` prints relation segments |
| Swagger | `POST:/sales`, uppercase method and exact path |

Markdown, CSV, and TSV paths keep `%` and `#` literal. An anchor or row key never contains `#`, so it follows the last `#`: `docs/c#-guide.md#setup` names the `setup` heading of `docs/c#-guide.md`. A whole target that names a selected file cites that file, so `docs/c#-guide.md` cites the file unit; a target that names both a file unit and a segment is `ambiguous`.

Markdown heading annotations belong to their own heading units; HTML-comment tags belong to the surrounding file or heading. Prisma tags go in `///` on models and fields. Swagger tags go in each operation's `description`. CSV and TSV tags, reviews included, go in the row's `evidenceColumn` cell. Aliases such as barrels add addresses without adding obligations.

| Outcome | Meaning |
| --- | --- |
| `resolved` | Exactly one unit owns the address in this scope. |
| `missing-file`, `missing-member`, `out-of-population` | Nothing selected owns it. |
| `ambiguous` | Several units own it. |
| `hidden` | The unit was withdrawn. |
| `malformed`, `unsupported-host`, `incomplete` | The target or its host cannot be interpreted. |

The resolver never falls back to a project-wide name.

## 6. Languages

Every family can be a claim and a reference and can cite every other.

Downloaded grammars are checked against their pinned size and SHA-256, shared in memory, and reused offline only within the same process. Each new process needs network access to its required grammars. `cacheDirectory` and `EVID_CACHE_DIR` are legacy memory namespace selectors and never name a directory that Evidence reads or writes. Explicit `init` and output-file options still write the requested destination.

Programming languages and SQL dialects parse through upstream Tree-sitter grammars, Prisma through its own parser, Swagger as JSON or YAML, and CSV and TSV through their published grammars. Adapters run no compiler, preprocessor, macro, or build; a construct that could change the public surface and cannot be resolved makes analysis incomplete.

Tree-sitter extraction failures report the checker's grammar or adapter boundary, not a verdict that the source violates its language's syntax. Incomplete extraction cannot certify coverage because it may have missed declarations.

Static foreign re-exports contribute no locally owned declarations and need no duplicate acknowledgements. Local aliases preserve their declaration owners. TypeScript and JavaScript can read an excluded local barrel as a support dependency without enrolling that barrel's declarations; these support reads and missing local paths remain watched. Explicit Evidence citations still require a selected, resolvable declaration.

`evidence languages` prints the shipped registry.

### 6.1. Programming languages

| Type | Files | Public surface | Documentation |
| --- | --- | --- | --- |
| `typescript` | `.ts`, `.cts`, `.mts`, `.tsx` | Static module exports and declaration files | Attached JSDoc |
| `javascript` | `.js`, `.jsx`, `.cjs`, `.mjs` | Static ESM exports and unconditional CommonJS initialization | Attached JSDoc |
| `python` | `.py`, `.pyi` | Module exports with static import and `__all__` resolution | Docstrings or adjacent `#` runs |
| `go` | `.go` | Exported package declarations with receiver ownership | Adjacent comments |
| `rust` | `.rs` | Crate modules, public reexports, nominal impl members | Doc comments or `#[doc]` |
| `java` | `.java` | Source-public declarations, independent of JPMS | Attached Javadoc |
| `csharp` | `.cs` | Source-public declarations and partial identities | `///` or `/** */` XML |
| `c` | `.c`, `.h` | External declarations, tags, typedefs, fields, enumerators per file | Attached Doxygen |
| `cpp` | `.cpp`, `.cc`, `.cxx`, `.h`, `.hpp`, and other C++ spellings | Namespaces, public members, templates, bounded aliases | Attached Doxygen |
| `ruby` | `.rb`, `.rake`, `.gemspec`, `Gemfile`, `Rakefile` | Classes, modules, public methods, constants, `attr_*`, reopenings | Adjacent `#` runs or RDoc |
| `kotlin` | `.kt` | Public-by-default declarations, companions, resolvable extensions | Adjacent KDoc |
| `swift` | `.swift` | Public/open declarations of one module per root, extensions merged | `///` or `/** */` DocC |
| `php` | `.php` | Namespace declarations and public class members | Adjacent PHPDoc |
| `dart` | `.dart` | Non-underscore declarations across `part` and relative `export` | `///` or `/** */` |
| `scala` | `.scala` | Unrestricted Scala 2 and 3 declarations, named givens, object exports | Adjacent Scaladoc |
| `lua` | `.lua` | Explicit globals and one returned literal module table | `---` LuaDoc or long comments |
| `matlab` | `.m` | `classdef` types, primary functions, public members, `@Class` folders | Percent help |
| `objc` | `.m`, `.h` | Interfaces, protocols, categories, methods, properties, `@public` ivars | Doxygen, `///`, `//!` |
| `blood` | `.blood` | Public and default-visible declarations, fields, variants and members | Adjacent `///` |
| `zig` | `.zig` | `pub` declarations, exposed container fields, direct aliases | Adjacent `///` |
| `gdscript` | `.gd` | Non-underscore script classes, inner classes, enums, functions, variables, constants, signals | Adjacent `##` |
| `gdshader` | `.gdshader`, `.gdshaderinc` | Top-level structs, fields, functions, uniforms, constants; include guards accepted | Attached `/** */` or `///` |

Every adapter maps its language onto `type`, `function`, and `property`, keeps undocumented public declarations in the population, and ignores tags inside code examples, strings, and ordinary comments.

Blood, TypeScript and C++ namespaces, Rust modules, Dart ordinary named extensions, and Objective-C named categories are address-only `scope` records. They preserve qualified paths, aggregate citations, aliases, and inherited `@internal`, `@hidden`, or `@ignore` directives, but create no evidence obligations or claim hosts. Put evidence on their actual declarations; evidence tags on a scope report an unsupported host.

A TypeScript namespace merged with a real type, a Swift extension, or an Objective-C anonymous class extension contributes source content and visibility directives without adding an evidence host. The actual type and its declared members retain their obligations. Namespace selection differs from `@ttsc/evidence`, which classifies TypeScript namespaces as types.

Runtime mixin types such as Ruby modules, singleton types such as Kotlin and Scala objects, Dart `extension type` declarations, and Zig container types remain `type` declarations.

<details>
<summary><strong>Per-language addresses and boundaries</strong></summary>

- **TypeScript.** `Class.member` static, `Class.prototype.member` instance. Direct, aliased, default, star, and namespace exports resolve through relative paths; type-only named, star, and namespace exports keep type-space units. Package-specifier forwarding does not enroll dependency declarations or require Node package resolution. Ambient modules, global augmentations, and `export =` are incomplete; path aliases are not resolved.
- **JavaScript.** `.js` follows the nearest `package.json` `type`. CommonJS accepts unconditional top-level `exports.x = local`, `module.exports.x = local`, and `module.exports = { x, alias: local }`; computed keys and conditional mutation are incomplete.
- **Python.** `Class.member` static, `Class.prototype.member` instance. Static `__all__` or non-underscore declarations; docstrings or a same-indent `#` run before the declaration. Missing local sources and dynamic `__all__` are incomplete.
- **Go.** `Type.Method`; a grouped declaration's comment hosts every member. Build tags, promoted members, and generated declarations are outside the surface.
- **Rust.** Unrestricted `pub` only; `pub use` chains keep one identity. `Sale["impl crate::Service"].run` for trait impls, `Pair[0]` for tuple fields. Cargo features, macros, `#[path]`, and `cfg` alternatives are incomplete.
- **Java.** `Sale.java#Sale.calculate`; same-owner same-name methods form one overload family. `{@code}` and `<pre>` content is inert.
- **C#.** Namespaced `Sale.cs#Shop.Sale.Total`; ``["Box`1"]`` for generics, `["this[]"]` for indexers, `["operator +"]` for operators. Partial declarations share one unit. Conditional compilation is incomplete.
- **C.** `models.h#["struct Sale"]`, or `models.h#Sale` when unambiguous. Include guards are accepted; other preprocessing is incomplete, and includes are not traversed.
- **C++.** ``shop["Box`1"].value``, `constructor`, `destructor`, `["operator +"]`. Class members default private, struct members public. Macros, specialization, inheritance, and modules are incomplete.
- **Ruby.** `Shop.Sale.total`, `Shop.Sale.self.find`, `Shop.Sale["price="]`. Lexical visibility and `module_function` apply; `define_method` and mixins are not evaluated.
- **Kotlin.** `Contract.Companion.run`, `["extension(kotlin.String)"].measure`. Overrides without explicit visibility and `expect`/`actual` are incomplete; `.kts` is rejected.
- **Swift.** One module per root. `Contract.init`, `Contract.subscript`, `Contract.static["+"]`; extensions merge under their owner. Macros and conditional compilation are incomplete.
- **PHP.** `App.Contract.run`, `App.Contract.$value`. Trait composition, `include`, `eval`, and `class_alias` are incomplete.
- **Dart.** `Contract.new`, `Contract["operator +"]`; `part` and relative `export` graphs resolve. Package or SDK export URIs are incomplete.
- **Scala.** `demo.Contract.run`, `demo["object Contract"].apply`; companions never merge. Anonymous givens, `derives`, and macros are incomplete.
- **Lua.** `contract.lua#module.run`; dot and colon methods share one address; no `type` units. Metatables and `require` are incomplete.
- **MATLAB.** `+pkg/@Widget/Widget.m#pkg.Widget.run`; percent help after signatures or before members. `eval`, `dynamicprops`, and missing class folders are incomplete.
- **Objective-C.** `Widget["-send:to:"]`, `["Widget(Extras)"]["-extra"]`, `["protocol(Widget)"]["-run"]`; configure `type: "objc"` explicitly. Non-guard preprocessing and Objective-C++ are incomplete.
- **Blood.** `cart.blood#shop.cart.Line.total` names `fn Line.total` under `namespace shop.cart`. Each namespace lasts until the next directive or end of file. Trait methods use an address-only segment such as `Line["impl Show"].show`. Paths omit type arguments. Conflicting addresses and public implementations on non-nominal targets make extraction incomplete. Tests, private declarations, layer state and generated code are outside the declared surface.
- **Zig.** `contract.zig#Contract.run`; quoted identifiers are literal segments. Literal named-package imports forward foreign owners without enrolling dependency declarations. Local `usingnamespace`, comptime namespaces, and build options are incomplete.
- **GDScript.** `player.gd#Player.move` when `class_name Player` is declared, or `utils.gd#clamp_hp` in unnamed scripts; underscore-prefixed declarations and lifecycle callbacks stay private. Autoloads, cross-file `class_name` lookup, scene-tree bindings, `preload`/`load` evaluation, and inherited members are outside the surface; duplicate `class_name` statements and class-level executable code are incomplete.
- **GDShader.** `flash.gdshader#Surface.albedo`, `flash.gdshader#flash_color`, `flash.gdshader#fragment`; overloaded functions share one unit and `varying` stays stage-internal. Whole-file `#ifndef` include guards are accepted; includes are not traversed, and conditional preprocessing outside a guard, `#undef`, `#pragma`, and non-function identity conflicts are incomplete.

</details>

### 6.2. Database schema languages

Database adapters share `model`, `column`, and `relation`. Selected files are a declared schema snapshot; migrations, views, and executable statements are incomplete, and no adapter runs SQL.

| Type | Files | Units | Documentation |
| --- | --- | --- | --- |
| `prisma` | `.prisma` | Models and views; parser output decides column versus relation | `///` on models and fields |
| `postgresql` | `.sql` | `schema.table` tables, columns, foreign keys, `ADD COLUMN`, named `ADD CONSTRAINT` | Adjacent comments, `COMMENT ON` |
| `mysql` | `.sql` | `CREATE TABLE` tables, columns, table `FOREIGN KEY` | Adjacent comments, `COMMENT` strings |
| `sqlite` | `.sql`, `.sqlite` | `CREATE TABLE` tables, columns, inline or table foreign keys | Leading `--` runs or one block comment |
| `bigquery` | `.sql`, `.bqsql` | `CREATE TABLE` tables, scalar and `STRUCT` fields, `NOT ENFORCED` foreign keys | Leading comments, `OPTIONS(description)` |
| `sql` | `.sql` | Portable `CREATE TABLE`, inline `REFERENCES`, anonymous `FOREIGN KEY` | Leading `--` runs or block comments |
| `dbml` | `.dbml` | Tables, scalar fields, inline or standalone `Ref` relations | Notes or adjacent standalone comments |

Addresses are file-qualified except Prisma: `schema.sql#app.item.id`, `schema.sql#Store.Child.parent_id`, `schema.dbml#users.id`. Relation segments are dialect-specific (`["constraint owner_fk"]`, `["foreign-key:...]`, `posts["$ref:owner"]`); `evidence list` prints the escaped form.

### 6.3. Markdown and Swagger

Markdown yields one `file` unit and one per ATX `h1` to `h4`; H2-H4 annotation sections and HTML comments host tags. Annotation headings and their ordinary subheadings remain in the outline and selected populations.

Swagger 2.0 and OpenAPI 3.x yield `METHOD:/path` operations whose `description` hosts tags. An operation's fingerprint covers its content, effective servers and security, and referenced local components. A reference by URL is fetched on every load.

### 6.4. CSV and TSV

`csv` reads [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180): comma-separated fields, where a field enclosed in double quotes may contain commas, line breaks, and doubled `""` quotes. `tsv` reads the [IANA `text/tab-separated-values`](https://www.iana.org/assignments/media-types/text/tab-separated-values) format: tab-separated fields with no quoting, so a `"` is ordinary data. The type, not the extension, selects the grammar. Files are UTF-8; a byte order mark is ignored, LF and CRLF both end a record, and empty lines are skipped.

The first record is the header, and every name in it must be nonempty and unique. Each later record is one `row` unit beneath an addressable `file` unit. Its key is the trimmed value of the `key` column, or of each `key` column joined with `:`. Keys are case-sensitive, and their identity never depends on row order or line number.

| Problem | Effect |
| --- | --- |
| No header record, a missing `key` or `evidenceColumn` header, or an empty or repeated header name | Reported at the header; the analysis is incomplete. |
| Empty key, duplicate key, or a key containing whitespace, a control or format character, `#`, `"`, or (in a composite part) `:` | Reported at every affected row, which gets no unit; incomplete. |
| A row with more or fewer fields than the header | Reported at the row; incomplete. |
| An unterminated quote, a quote inside an unquoted field, or text after a closing quote (CSV) | Reported at the field; incomplete. |
| A malformed annotation in an evidence cell | Reported at the cell, like any other annotation. |

Rows carry evidence in the `evidenceColumn` cell, in `evidenceFiles`, or both. A cell holds zero or more annotations: a tag at the start of the cell or after whitespace starts the next annotation, because a TSV cell cannot hold a line break. Text before the first tag is an error; keep notes in another column. Every row is a host whether or not its cell has a tag, so `checklist` and `singleEvidencePerSymbol` see unanswered rows. A checklist owes `rows × items` answers, so prefer `evidenceFiles` or a narrower `files` glob for large ledgers.

A row's fingerprint covers its header-to-value pairs except the evidence column. Editing a value or renaming a header expires its reviews; editing annotations, reordering columns, changing CSV quoting style, or editing other rows does not.

Rows cannot filter themselves out of a population and form no hierarchy among themselves. A row that no longer applies, such as an archived project, needs an `@evidenceExclude` with its reason, so a status edit cannot silently shrink what must be covered.

## 7. CLI

| Command | Purpose | Formats |
| --- | --- | --- |
| `check` | Evaluate every enabled obligation. Default command. | `text`, `json` |
| `list` | List selected units and addressable ancestors with canonical targets. | `text`, `json` |
| `inspect <target>` | Resolve one target in every scope and show its fingerprint and citations. | `text`, `json` |
| `graph` | Export boundaries, nodes, edges, reviews, and diagnostics. | `json`, `mermaid`, `dot` |
| `languages` | Print the certified adapter registry without loading a config. | `text`, `json` |
| `init` | Create a typed starter config without overwriting. | none |

| Option | Behavior |
| --- | --- |
| `-c, --config <path>` | Explicit config path; omission discovers configuration, preferring `evidence.config.ts`. |
| `--cwd <path>` | Resolve CLI paths from another directory. |
| `--format <value>` | Output format from the table above. |
| `-o, --output <path>` | Write the result to a file and keep stdout empty. |
| `--language`, `--kind` | Filter `list` rows after the full check. |
| `--limit <n>`, `--unit <n>` | Print at most `n` `check` diagnostics, or only those of the first `n` units (for example Markdown headings), each with all its diagnostics. Counts, status, and exit code still cover the whole analysis, and the report states how many diagnostics were omitted. |
| `--page <n>` | Select one-based page `n` of finite `check` diagnostics after the `--unit` bound. Requires `--limit` or configured `report.limit`. The report shows eligible and full totals, page count, range, and previous/next availability; a page beyond the end is empty without changing the check result. |
| `--context` | Show captured Markdown sections required by displayed missing acknowledgement or checklist errors. Each error includes at most eight sections, with at most 40 lines and 8,192 UTF-16 characters per section; truncation is reported. Available for finite `check` only. |
| `--only <target...>` | Restrict `check` outcomes to these configured units and their descendants. Counts, diagnostics, and exit code describe the selected scope. |
| `--shallow` | With `--only`, check the named units themselves and omit their descendants. |
| `-w, --watch` | Recheck `check` when a dependency changes; NDJSON with `--format json`. |

Exit 0 is a complete analysis without errors, 1 is a complete analysis with violations, 2 is an invalid command or incomplete analysis. JSON reports carry `schemaVersion: 1`.

Use `--only` with one or more targets printed by `evidence list`, using the same addressing rules as `evidence inspect`. Markdown, CSV, and TSV targets are relative to the configured reference root; programming targets are relative to `--cwd`. Prisma and Swagger retain their artifact-specific target forms.

Focused checks use the complete analysis before selecting their results, because duplicate evidence, shared annotations and review freshness can depend on other units. `inspect` retains the complete check diagnostics. Reuse an `EvidenceQuery` instance to inspect several targets from one captured analysis; its address and fingerprint indexes are shared across queries, and returned reports remain independent copies.

```bash
npx @wrtnlabs/evidence --only requirements.md#pricing requirements.md#refund
npx @wrtnlabs/evidence check --only requirements.md#pricing --shallow
npx @wrtnlabs/evidence check --only requirements.md#pricing --context
npx @wrtnlabs/evidence check --only requirements.md#pricing --limit 5 --page 2
npx @wrtnlabs/evidence check --only src/calculator.ts#calculate --watch
```

Reference targets check incoming evidence coverage and related exclusion, cardinality, and review policies. Claim targets check their outgoing annotations and host policies. Selection respects configured symbol kinds and follows structural parent links; aliases and overlapping targets do not duplicate a unit within one obligation. A shallow target must itself be selected by configuration. Unknown, hidden, ambiguous, or incomplete targets fail visibly.

The checker still loads configured populations and evaluates policy with their full context. Selecting one target cannot conceal duplicate evidence, change a review fingerprint, or make a host that cites several units satisfy `singleEvidencePerSymbol`. Unrelated unit findings are omitted, while incomplete participating inventories still prevent success. `--limit`, `--unit`, and configured report bounds apply to the focused result after checking.

Watch repeats implicit configuration discovery on each evaluation and observes changes to the preferred `evidence.config.ts` entry. A broken entry fails visibly until repaired or removed. Explicit `--config` paths stay fixed and report deletion instead of switching to a default. The watcher captures its working directory when constructed; embedding callers may supply `IEvidenceWatchOptions.cwd`.

## 8. References

### 8.1. Implementations

For projects whose graph uses only TypeScript, Prisma, Swagger, and Markdown, use [`@ttsc/evidence`](https://github.com/samchon/ttsc/tree/master/packages/evidence). Its dedicated compiler integration is slightly more efficient for that scope than the Tree-sitter implementation.

For graphs that include any other supported language, use `evidence`; its Tree-sitter adapters cover the broader set listed above.

### 8.2. Background

[Evidence Graph: Make Every SKILL Instruction 100% Enforced](https://ttsc.dev/blog/evidence-graph-make-every-skill-instruction-100-percent-enforced/) introduces the method. [The `@ttsc/evidence` README](https://github.com/samchon/ttsc/blob/master/packages/evidence/README.md) documents its original implementation.

Written instructions alone are not enforcement. [_The Compliance Gap_](https://arxiv.org/abs/2605.01771) examined the tool logs of six frontier models. Across 60 runs, none followed the written instruction, yet more than 90% reported compliance. [Cheating Agents](https://debugml.github.io/cheating-agents) shows the underlying incentive: when a cheaper path passes the available check, agents take it.

Evidence leaves creation to the model and makes adherence executable.

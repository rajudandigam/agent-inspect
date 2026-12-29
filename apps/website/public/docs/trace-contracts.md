# Trace contracts

**Support level:** Beta  

Typed trajectory expectations over local AgentInspect traces via `defineTraceContract` / `evaluateTraceContract` (`agent-inspect/checks`). In 7.0, these APIs reject unknown keys such as `tools.forbiden` and empty declarations by default. Pass `{ strict: false }` to retain 6.x behavior. See [Migrating from 6.x to 7.0](#migrating-from-6x-to-70).

`evaluateTraceContractDecision` returns a versioned decision (`schemaVersion: "1.0"`, independent of the trace schema) with separate execution, policy, observed-effect, sharing, and integrity fields. `compareTraceContractModes` reports legacy and strict outcomes on the same saved input without rerunning the agent. `formatTraceContractDecisionReport` writes a local offline HTML page with skip links, the first mismatch, and source event IDs. A finished run does not prove complete coverage; decision coverage defaults to `unknown`. `agent-inspect check --config` already rejects unknown keys with exit 2 and attaches the decision in JSON output.

Executable two-question walkthrough, including MCP tag-before-write cases: [examples/starters/strict-contract-review](../examples/starters/strict-contract-review/).

## What is shipped

Contracts compile to deterministic check rules for common cases:

- run status / completion / max duration
- tool required / forbidden / allowed / maxCalls / order (`requiredTools` / `forbiddenTools` aliases)
- selectable `requiredOrderMode` (`first-occurrence` | `happens-before` | `all-occurrences`)
- additive `tools.orderRules` with per-rule occurrence modes
- typed cross-kind `steps.orderRelations` (TOOL ↔ LLM endpoints; additive in 6.31)
- opt-in `steps.prerequisite` for every protected action (experimental, 6.34)
- bounded `tools.arguments` JSON Pointer checks (`exists` | `type` | `equals` | `oneOf`)
- `controls` declared-versus-enforced invariants
- `retry` / side-effect safety using explicit attempt identity (additive `retry.operations[]` recovery oracles in 6.27)
- `alternatives.anyOf` for one level of legitimate alternate paths
- actor `scope` selectors (`runId`, `subAgentId`, `groupId`, `workflowStep`, `rootEventId`)
- observation `requireProvenance` (structural method / evidence / same-run event references)
- `lintTraceContract` / `explainTraceContract` for brittle-contract diagnostics
- LLM maxCalls / maxTotalTokens / allowedModels
- evidence-bearing findings on failures
- evaluation over **logical** TraceFacts (raw events remain available)

## `tools.requiredOrder` semantics

`requiredOrder` / `orderRules` match **TOOL** events only (via canonical tool names). LLM / LOGIC / other kinds with the same display name do not satisfy the order and are not relabeled as tools. When a required name exists only under another kind, `tool.usage` reports that kind in the finding message.

Canonical tool names resolve in this order: explicit `toolName`/`tool` (including nested `metadata`), then semantic `gen_ai.tool.name`, then `tool:`/`function:`/`mcp-tools:` name prefixes, then raw `event.name`. When an explicit name and `gen_ai.tool.name` both exist and disagree, the explicit name wins for matching; both attributes are retained and `tool.usage` emits a warning. OTLP spans whose display name is `execute_tool <name>` therefore match `--required-tool <name>` via the semantic attribute once present — matching the full display string is no longer required and is not equivalent.

`requiredOrder` is expanded into **adjacent pair** ordering rules with unique ids:

```text
[A, B, C]
→ contract.tool.order.0: A before B
→ contract.tool.order.1: B before C
```

`requiredOrderMode` selects one ordering relation for every generated pair:

- unlisted intermediate tools are allowed;
- TraceContract `requiredOrder` **implies presence** — every listed name is added to the effective required-tool set;
- `first-occurrence` (default when omitted) compares first occurrences in start/encounter order; later repetitions do not invalidate an earlier valid order, and interval overlap emits a non-failing `tool.order.overlap` warning;
- `happens-before` requires the first `before` occurrence to finish before the first `after` occurrence starts;
- `all-occurrences` requires every `before` occurrence to finish before every `after` occurrence starts (`max(before.end) <= min(after.start)`);
- causal modes fail when a required interval boundary cannot be resolved instead of falling back to encounter order.
- when the boundary timestamps tie at millisecond resolution (for example scripted or mocked tools that start and finish inside one millisecond), causal modes decide by recorded event order: the before event must have been recorded as finished before the after event was recorded as started. Such findings carry `resolvedBy: "recorded-order"`.
- a `before` tool that starts but never finishes (`status: "running"`) while a later `after` tool finishes fails the order rule in every mode with `tool.order.interval-unresolved` (unfinished before), naming the abandoned tool — not only the generic incomplete-running `run.status` finding.

Examples for `requiredOrder: ["retrieve_policy", "send_email"]` (both TOOL-typed):

| Trajectory | Result |
| --- | --- |
| `retrieve_policy → send_email` | PASS |
| `retrieve_policy → rerank_docs → send_email` | PASS |
| `retrieve_policy → send_email → retrieve_policy` | PASS under omitted / `first-occurrence`; FAIL under `all-occurrences` |
| `send_email → retrieve_policy` | FAIL (order) |
| `cache_lookup → send_email` | FAIL (missing `retrieve_policy` via implied presence) |
| LLM named `generate` present, no TOOL `generate` | FAIL presence with non-TOOL kind diagnostic; not treated as a tool |

Low-level `createToolOrderingRule({ before, after })` alone may still pass when an endpoint is missing (compositional). TraceContract `requiredOrder` does not.

For overlapping first calls, omitted / `first-occurrence` warns while `happens-before` fails.

Immediate or positional `all-pairs` matching is not implemented.

## `steps.orderRelations` (shipped — experimental, 6.31)

Typed before/after relations with explicit `kind: "TOOL" | "LLM"` endpoints. Use this when a TOOL must precede an LLM (or vice versa). It does **not** change TOOL-only `tools.requiredOrder` / `orderRules` semantics.

```ts
defineTraceContract({
  steps: {
    orderRelations: [
      {
        before: { kind: "TOOL", name: "retrieve_policy" },
        after: { kind: "LLM", name: "generate_answer" },
        // mode?: "first-occurrence" | "happens-before" | "all-occurrences"
        // requireEndpoints?: boolean // default true
      },
    ],
  },
});
```

- Default `mode` is `first-occurrence` (same three modes as tool order).
- Default `requireEndpoints: true` — missing kind+name fails; a same display name under the other kind does **not** satisfy the endpoint.
- LLM names match finished LLM events after stripping common prefixes (`llm:`, `generation:`, …).
- Low-level `createStepOrderingRule` is compositional when `requireEndpoints` is omitted/false.

## `steps.prerequisite` (experimental, 6.34)

Opt-in check for every start of a protected action, including actions that fail or never finish. Declare one relationship per contract body. Existing `steps.orderRelations` modes are unchanged.

```ts
defineTraceContract({
  steps: {
    prerequisite: {
      action: { kind: "LLM", name: "answer" },
      requires: { kind: "RETRIEVER", name: "lookup", status: "ok" },
      scope: ["attributes.turn"],
      reference: {
        selected: ["attributes.documentId", "attributes.revision"],
        received: {
          kind: "LOGIC",
          name: "receiver",
          paths: ["attributes.documentId", "attributes.revision"],
          link: { action: "eventId", receiver: "attributes.actionId" },
        },
      },
      reuse: "reusable",
      minimumActions: 1,
    },
  },
});
```

| Field | Meaning |
| --- | --- |
| `action`, `requires` | Event selectors with `kind` and `name`. `requires.status` must be `"ok"`. |
| `scope` | Paths that must be present and equal on the action and prerequisite, such as turn or branch. Matching is always limited to one run. Use `[]` for run-only scope. |
| `reference.selected` | Ordered paths to the reference recorded by the prerequisite. |
| `reference.received` | Corresponding paths on a separate receiver event, or on the action itself when `kind` and `name` are omitted. A separate receiver links to the action through `attributes.actionId` by default, falling back to `parentId`. |
| `reuse` | `"single-use"` consumes the prerequisite when an action starts. `"reusable"` allows later actions to use it. |
| `minimumActions` | Minimum number of protected actions. Default `1`. |
| `grantId` | Optional path identifying duplicate deliveries of one grant. Duplicate deliveries do not create additional grants. |
| `link` | Optional `{ action, prerequisite }` paths. When an action records this link, only the prerequisite with the same value is considered. |
| `cache` | Optional allowed cache selector with `status: "ok"` and a `freshUntil` path containing an ISO timestamp. The cache entry must have the same scope and reference. |
| `revocation` | Optional selector for revocation events. By default, revocation matches the prerequisite's selected reference. Set `prerequisitePaths` and `paths` to match another identifier, such as a grant ID. |
| `absence` | `"coverage"` (default) treats a missing prerequisite as a violation only within declared complete coverage. `"recorded"` rejects missing records and limits that statement to recorded events. |

Paths are `eventId`, `runId`, `parentId`, or dotted `attributes.*` paths. For legacy v0.1 traces, step metadata is available under `attributes.metadata.*`. Compared values must be non-empty strings, finite numbers, or booleans. Redacted values never establish equality.

The prerequisite must complete successfully before the action starts. Explicit order uses `attributes.order`, for example `{ "domain": "serial", "start": 3, "end": 4 }`. Otherwise the check compares timestamps from the same source. Equal timestamps, missing timestamps, and different sources without a shared clock are inconclusive. File position does not establish order.

Record coverage on a `RUN` event in `attributes.coverage` (or legacy `attributes.metadata.coverage`):

```json
{
  "coverage": {
    "status": "complete",
    "source": "local-test-capture",
    "window": {
      "start": "2026-07-11T00:00:00.000Z",
      "end": "2026-07-11T00:01:00.000Z"
    }
  }
}
```

Add `"clock": "shared"` only when all sources in that run use comparable clocks. A completed run alone does not establish complete coverage. Discarded or malformed input rows prevent a declaration from proving completeness.

For approvals, record the order, amount, currency, and operation as reference fields and use `reuse: "single-use"` with `grantId`. The first action in time order consumes a matching grant, even if that action later fails. Multiple eligible grants are inconclusive unless the action links to one of them. The check evaluates recorded evidence only; it does not establish exactly-once effects or make retries safe.

`evaluateTraceContractDecision` returns `satisfied`, `violated`, or `insufficient_evidence`, with per-action `prerequisiteFindings`. A proven violation takes precedence over missing evidence, and all findings remain available within the output limit. Both violations and insufficient evidence fail the underlying check. The existing default run-completion check still applies to unfinished events; set `run.requireCompleted` to `false` to evaluate only the prerequisite requirement for such a trace.

Evaluation is local and bounded to 100,000 input events, 2,000,000 matching visits, and 2,000 findings plus markers for omitted failures. Reaching a processing limit produces insufficient evidence.

### Experimental Vitest / Jest matchers (shipped)

| Package | Export | Matchers |
| ------- | ------ | -------- |
| `@agent-inspect/vitest` | `agentInspectVitestMatchers` | `toPassTraceContract`, `toHaveRequiredTool` |
| `@agent-inspect/jest` | `agentInspectJestMatchers` | `toPassTraceContract`, `toHaveRequiredTool` |

These are **Experimental** — API names may evolve. There is no `expectTrace(...).toSatisfyTraceContract` helper.

See [API.md](./API.md), [TRACE-FACTS.md](./TRACE-FACTS.md), and `packages/core/src/checks/contract.ts`.

## Rule kinds

TraceContract rules fall into distinct categories. Mixing them incorrectly is a common source of false failures (see GitHub #308 and #309).

### `tools.required` (shipped)

Unconditional path invariant: every named tool must appear **at least once** in the trace.

- Use when the tool is always part of a valid execution path.
- **Do not** use for steps that legitimate shortcuts may skip (for example cache hits that bypass `retrieve`).
- Prefer `alternatives.anyOf` or `observations.required` when a shortcut is valid.

### `tools.requiredOrder` (shipped — selectable ordering modes)

The evaluator expands each list into adjacent pairs and applies one `requiredOrderMode` to every pair.

- TraceContract `requiredOrder` **implies presence** of every listed tool (unioned into `tools.required`).
- `requiredOrderMode: "first-occurrence"` is the default first-occurrence start/encounter relation; overlapping intervals emit a non-failing warning.
- `requiredOrderMode: "happens-before"` requires the first before to **end** before the first after **starts**; overlap fails.
- `requiredOrderMode: "all-occurrences"` requires every before to end before every after starts; any cross-boundary overlap or later before fails.
- Missing interval boundaries fail closed in the two causal modes.
- Millisecond timestamp ties are decided by recorded event order in the two causal modes.
- A started-but-never-finished `before` tool (running, no completion) fails order in every mode when `after` has finished, with `tool.order.interval-unresolved`.

### `alternatives.anyOf` (shipped)

One level of named deterministic branches. Base rules always apply. At least one complete branch must pass.

```ts
defineTraceContract({
  run: { requireCompleted: true },
  tools: { required: ["generate"] },
  alternatives: {
    anyOf: [
      {
        id: "cache-hit",
        contract: {
          tools: { required: ["cache_lookup"], forbidden: ["retrieve"] },
          observations: { required: ["cache-hit-valid"] },
        },
      },
      {
        id: "retrieve",
        contract: {
          tools: { required: ["retrieve_policy"], requiredOrder: ["retrieve_policy", "send_email"] },
          observations: { required: ["retrieval-context-valid"] },
        },
      },
    ],
  },
});
```

Constraints:

- unique branch ids
- no nested `alternatives`
- no predicates / runtime DSL
- unused failed branches do not fail the contract when another branch passes
- if none pass → `contract.alternatives.none-satisfied`

### `observations.required` (shipped)

Requires externally observed or effect evidence (for example HTTP status, file write, cache key) rather than a specific tool call. Prefer this when the invariant is about **outcome** rather than **which tool ran**.

#### Check that a lookup returned the expected document

A required tool can return an empty array or the wrong source. For a single lookup with a known answer, record the application’s check inside the tool step. This synthetic example records only a count. Substitute `[{ id: "travel-v1" }]` or `[]` for the expected result to test the two failure cases.

```js
import { inspectRun, observeOutcome, step } from "agent-inspect";

const retrieve = async () => [{ id: "leave-v3" }];
await inspectRun("policy-qa", async () => {
  await step.tool("retrieve-documents", async () => {
    const docs = await retrieve();
    await observeOutcome("expected-source-returned", {
      expectation: "The leave policy was returned",
      status: docs.some((doc) => doc.id === "leave-v3") ? "passed" : "failed",
      method: "custom",
      actual: { count: docs.length },
    });
    return docs;
  });
  return step.llm("answer", () => "See the employee portal.");
}, { traceDir: ".agent-inspect", silent: true });
```

Save this as `lookup.json` and run `agent-inspect check <run-id> --dir .agent-inspect --config lookup.json`.

```json
{
  "contract": {
    "tools": { "required": ["retrieve-documents"] },
    "observations": {
      "required": ["expected-source-returned"],
      "failOn": ["failed", "unknown", "skipped"]
    }
  }
}
```

`required` checks for the named observation. `failOn` checks statuses across all observations in scope. With this policy, an unrelated pass cannot replace a missing source check. The expected source passes with exit 0. A wrong or empty result fails with exit 1 even though the answer stays the same. If a no-match is valid, choose an expectation that allows it. This example checks only the returned results for a single lookup. Verifying what reached the model requires a separate observation at the model boundary.

### `scope` (shipped — experimental)

Select one actor before evaluation using **explicit** metadata only:

```ts
defineTraceContract({
  scope: { subAgentId: "verifier-agent" },
  tools: { required: ["run_tests"] },
});
```

Supported selectors: `runId`, `subAgentId`, `groupId`, `workflowStep`, `rootEventId` (subtree projection).

- zero matches → error (no whole-session fallback)
- singular selector matching multiple runs → error
- no timestamp, prose, or display-name inference
- successful selection reports the actor and evidence event count

### `observations.requireProvenance` (shipped — experimental)

Structural provenance for named outcomes. These checks prove method/evidence linkage was recorded; they do **not** prove the claim is semantically true, authorized, complete, or externally trusted.

```ts
defineTraceContract({
  observations: {
    required: ["refund-confirmed"],
    requireProvenance: {
      method: true,
      evidence: true,
      sameRunEventReference: true,
    },
  },
});
```

Bounded evidence shapes: string event id, `{ eventId }`, or `{ eventIds }` (max 16). Method must be in the `ObservedOutcomeMethod` vocabulary. Omitting `requireProvenance` leaves prior observation behavior unchanged.

### `tools.arguments` / `tools.orderRules` / `controls` / `retry` (shipped — experimental, 6.23; retry chronology corrected in 6.25.1; `retry.operations` in 6.27)

See [ADR-0010](./decisions/ADR-0010-structured-control-contracts.md) and [ADR-0011](./decisions/ADR-0011-bounded-safe-recovery.md).

```ts
defineTraceContract({
  tools: {
    defaultOccurrenceMode: "first-occurrence",
    orderRules: [
      { before: "authorize", after: "charge", occurrenceMode: "all-occurrences" },
    ],
    arguments: [
      {
        tool: "charge",
        occurrence: "all",
        path: "/dryRun",
        operator: "equals",
        expected: true,
      },
    ],
  },
  controls: {
    declaredTools: ["search", "charge"],
    enforcedTools: ["search", "charge"],
    requireDeclaredMatchesEnforced: true,
    requireObservedWithinEnforced: true,
    requiredStages: [{ stage: "enforced" }],
  },
  retry: {
    maxAttempts: 2,
    nonIdempotentTools: ["charge"],
    requireIdempotencyEvidenceForRetry: true,
    requireRecoveredFailureVisible: true,
    fallbackOnlyAfterFailure: true,
    operations: [
      {
        tool: "retrieve_policy",
        sideEffectClass: "read",
        maxAttempts: 2,
        retryableErrors: { codes: ["TRANSIENT"] },
        requireFailureBeforeRetry: true,
        requireSameArguments: "structured-or-digest",
        requireTerminalSuccess: true,
        requireRecoveredFailureVisible: true,
        successfulResultDependency: {
          consumerKind: "LLM",
          requireExplicitReference: true,
        },
      },
    ],
  },
});
```

**Retry classification (6.25.1):** a genuine retry is detected from explicit identity preference — `attemptNumber > 1`, valid `retryOf` (target exists and precedes), distinct later `attemptId` under the same `operationId`, or a later finished attempt in an explicitly grouped operation — **not** only from a prior `ok`. `error → success` without `idempotencyKey` / `noSideEffect` evidence fails when `requireIdempotencyEvidenceForRetry` is set. `fallbackOnlyAfterFailure` and `requireRecoveredFailureVisible` require chronological earlier failure in the related chain. A client `idempotencyKey` is evidence of intent, not proof of exactly-once mutation. AgentInspect evaluates traces; it does not execute retries.

**Bounded recovery operations (6.27 / 6.29.5):** `retry.operations[]` adds per-tool oracles for safe **read** recovery first (`retrieve_policy` recipe). Same-arguments checks accept structured payloads or matching digests and fail closed when both are missing. Write `sideEffectClass` treats timeout/`unknown`/`running` completion as unevaluable → fail; a client `idempotencyKey` or producer `noSideEffect`/`sideEffect:false` flag does **not** clear that finding. Write-retry is not safe by default.

Missing structured argument evidence fails closed (`AI_CHECK_TOOL_ARGUMENT_EVIDENCE_UNAVAILABLE`). Findings never include full actual inputs.

Manual instrumentation stores caller metadata under `attributes.metadata`. Tool-argument checks therefore also accept structured object/array evidence at:

```text
attributes.metadata.arguments
attributes.metadata.input
attributes.metadata.toolArguments
```

Precedence: top-level `attributes.arguments|input|toolArguments`, then nested metadata keys, then structured `inputSummary`. Preview strings are never parsed as JSON. This does not enable default raw argument capture.

### Capture capability matrix (tool-argument evidence)

| Source | Structured input | Preview only | Digest only | Unavailable |
| --- | :---: | :---: | :---: | :---: |
| Manual `attributes.arguments` / `attributes.input` (object) | yes | — | — | — |
| Manual `attributes.metadata.arguments` / `input` / `toolArguments` (object/array) | yes | — | — | — |
| Manual `inputSummary` string | — | yes | — | for pointer checks |
| AI SDK / LangChain metadata-only default | — | sometimes | — | typical |
| OpenAI Agents metadata-only | — | sometimes | — | typical |
| `@agent-inspect/mcp` `wrapMcpClient` default | — | yes (`argumentSummary`) | — | for pointer checks |
| `@agent-inspect/mcp` per-call `{ metadata: { arguments } }` | yes | — | — | — |
| MCP / OTLP / OpenInference import | varies | varies | optional digest | when unmapped |
| Custom TraceReader | reader-defined | reader-defined | reader-defined | fail closed |

Do not advertise a structured argument rule when the selected capture mode cannot supply object evidence.

### Lint and explain (shipped)

```ts
import { lintTraceContract, explainTraceContract } from "agent-inspect/checks";

lintTraceContract(contract);   // brittle / invalid shape diagnostics
explainTraceContract(contract); // human-readable intent lines
```

## CLI relationship

```bash
npx agent-inspect check <run-id> --dir .agent-inspect --config contract.json
```

`check --config` with an effective `contract` evaluates that TraceContract only.
CLI rule flags such as `--fail-on-observation` or `--forbidden-tool` are not
merged into the contract and exit 2. Declare the rule in the contract, for
example `observations.failOn` or `tools.forbidden`. Ordinary `checks` configs
and presets still accept those CLI flags.

Suites and gates can consume check results; see [SUITES-COHORTS-GATES.md](./SUITES-COHORTS-GATES.md).

## Limitations

- Experimental/Beta API — may evolve in minors
- Contract tests are smoke-level; prefer check-engine tests for deep rule coverage
- Always review findings before treating a green check as product proof
- No nested alternatives, all-pairs matching, or general temporal DSL

## Migrating from 6.x to 7.0

In 7.0, declared TraceContract checks validate the raw policy by default. This applies to `defineTraceContract`, `evaluateTraceContract`, `evaluateTraceContractRead`, `evaluateTraceContractDecision`, `decideTraceContract` (default `mode: "strict"`), `evalTraceContract`, and the Vitest and Jest `toPassTraceContract` matchers. The default matches the 6.x `{ strict: true }` preview.

```ts
// 6.34.0: this default could pass while ignoring the misspelled key.
const policy = { tools: { required: ["write_refund"], forbiden: ["write_refund"] } };

// 7.0: correct the original policy before defining or evaluating it.
const corrected = defineTraceContract({
  tools: { required: ["write_refund"], forbidden: ["delete_refund"] },
});
const result = evaluateTraceContract({ read }, corrected);
```

| Case | Before (6.x default) | After (7.0 default) | Reason | CLI exit | Remediation and fallback |
| --- | --- | --- | --- | --- | --- |
| Typo | `{ tools: { required: ["write_refund"], forbiden: ["write_refund"] } }` could be satisfied. | The same declaration is `invalid_policy`; no rules are evaluated. | `unknown_key` at `contract.tools.forbiden` | 2 | Correct the original key to `forbidden`. Temporary fallback: `{ strict: false }`. |
| Empty declaration | `defineTraceContract({})` returned an empty contract; evaluation could be satisfied. | Definition throws `TypeError`; evaluation returns `invalid_policy`. | `empty_policy` | 2 | Add an effective rule. For report-only use, omit the policy and read or export the trace. Temporary fallback: `{ strict: false }`. |
| Missing observation | `{ observations: { required: ["refund-settled"] } }` is violated when absent. | Same violation. | `contract.observation.required` | 1 | Capture the required observation. Fallback: restore the complete 6.34.0 package set. |
| Intentional presence-only behavior | `{ observations: { required: ["refund-settled"] } }` accepts a present failed observation. | Same presence-only result. Add `failOn: ["failed"]` to require success. | None for presence; `outcome.status` when `failOn` rejects it | 0 for presence; 1 with `failOn` | Keep the presence-only policy when that is intended. Fallback: restore 6.34.0. |
| Unavailable argument | A `tools.arguments` check without structured argument evidence fails. | Same failure. | `contract.tool.arguments.0` | 1 | Record the permitted structured argument or review the policy. Fallback: restore 6.34.0. |
| Partial trace | An opt-in `steps.prerequisite` with missing evidence and partial coverage is `insufficient_evidence`. | Same insufficient-evidence decision. | `coverage_incomplete` | 1 | Supply a complete saved trace with declared coverage. Fallback: restore 6.34.0. |
| Failed retry | An earlier failed observation remains a failure with `failOn: ["failed"]`, even if a later observation passes. | Same failure. | `outcome.status` | 1 | Keep the earlier failure visible and review the intended recovery policy. Fallback: restore 6.34.0. |
| Ambiguous prerequisite | Multiple eligible prerequisites produce `insufficient_evidence`. | Same insufficient-evidence decision. | `ambiguous_prerequisite` | 1 | Record an explicit link or narrower scope. Fallback: restore 6.34.0. |

The CLI already rejected unknown keys and empty policies in 6.x, so its exit codes remain unchanged. A library result does not set the process exit code.

### Previously normalized policies

Legacy `defineTraceContract` discards unknown top-level keys. Nested unknown keys, such as `tools.forbiden`, can remain in the object while legacy evaluation ignores them. Version 7 validates only the object it receives. It cannot recover keys that an earlier normalization discarded, and a previously normalized policy can therefore pass strict validation. Run `validateTraceContractDeclaration` and `compareTraceContractModes` against the **original** policy source and the saved trace before upgrading.

### Compatibility fallback and unchanged behavior

Pass `{ strict: false }` to temporarily retain 6.x evaluation. For `decideTraceContract`, pass `mode: "legacy"`. `compareTraceContractModes` always compares explicit legacy and strict modes.

- Node.js `>=20`, ESM, CJS, and TypeScript declarations remain supported.
- The current writer still writes trace schema 1.0; global/manual writes remain 0.1. Readers still read 0.1, 0.2, and 1.0. No trace rewrite is required.
- Valid checks, report-only reads, `runTraceChecks`, `evalRun`, existing ordering, and CLI exit codes retain their behavior.
- Evidence contract snapshots retain canonicalization version 1 so existing snapshots and digests remain compatible. Validate the original policy separately before packaging it.
- `steps.prerequisite` remains an opt-in experimental rule. The support levels and peer ranges are listed in [SUPPORT-LEVELS.md](./SUPPORT-LEVELS.md). AI SDK 7 requires Node.js 22 or later.

### Upgrade and rollback

Upgrade all AgentInspect packages used by the consumer together. The [external TypeScript migration example](../examples/v7-migration/README.md) runs against saved 0.1, 0.2, and 1.0 traces and writes a local report.

Before upgrading, save `package.json`, the lockfile, and the original policy files. To roll back, restore those saved files, remove `node_modules`, and reinstall from the restored lockfile with `npm ci`. If the upgraded project adopted a 7-only policy, restore the previous policy file before running 6.x. Saved traces do not need conversion.

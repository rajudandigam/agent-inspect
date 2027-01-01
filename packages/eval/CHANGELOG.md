# @agent-inspect/eval

## 7.0.3

### Patch Changes

- 718b298: Ship 7.0.3: reject malformed evalRun check entries before reading a trace or running any rule.
- Updated dependencies [718b298]
  - agent-inspect@7.0.3
  - @agent-inspect/circuit@7.0.3
  - @agent-inspect/guardrails@7.0.3

## 7.0.2

### Patch Changes

- 924dcdb: Ship 7.0.2: clarify that default local redaction is key-based, and add the offline Python OTLP recipe for distinct page-read and forbidden send-attempt checks.
- Updated dependencies [924dcdb]
  - agent-inspect@7.0.2
  - @agent-inspect/circuit@7.0.2
  - @agent-inspect/guardrails@7.0.2

## 7.0.1

### Patch Changes

- 76a90ed: Ship 7.0.1 stabilization: reject dropped CLI contract flags and ignored evalRun rules, record AI SDK error finishes and OpenAI Responses usage, close unfinished OpenAI Agents work as unknown, show failed observed outcomes in the CLI, require named retrieval observations, keep disabled tracing quiet, record the default nested lookup tool, characterize adapter recovery, and add the offline SkillCI routing recipe.
- Updated dependencies [76a90ed]
  - agent-inspect@7.0.1
  - @agent-inspect/circuit@7.0.1
  - @agent-inspect/guardrails@7.0.1

## 7.0.0

### Major Changes

- eb0d47b: Make strict validation the default for declared TraceContract checks, including evaluation and Vitest/Jest matchers. Unknown keys, malformed rules, and empty policies now fail before evaluation. Use `{ strict: false }` as a temporary migration fallback. Trace schemas, readers, writers, and CLI behavior remain compatible.

### Patch Changes

- Updated dependencies [eb0d47b]
  - agent-inspect@7.0.0
  - @agent-inspect/guardrails@7.0.0
  - @agent-inspect/circuit@7.0.0

## 6.34.0

### Minor Changes

- 4acc660: Add experimental opt-in TraceContract `steps.prerequisite` to check every start of a protected action against a scoped, successful prerequisite. Decisions and offline reports distinguish satisfied actions, violations, and insufficient evidence.

### Patch Changes

- Updated dependencies [4acc660]
  - agent-inspect@6.34.0
  - @agent-inspect/guardrails@6.34.0
  - @agent-inspect/circuit@6.34.0

## 6.33.0

### Minor Changes

- bbcc471: Add AI SDK 7 and Vitest 4 and 5 support, with packed compatibility matrices for both integrations. The Vitest reporter records test file and retry attempt identity.

  The AI SDK adapter now requires `ai@^6.0.111 || ^7.0.0`. AI SDK 6.0.0 through 6.0.110 do not dispatch telemetry integrations. The root package continues to support Node >=20.

### Patch Changes

- Updated dependencies [bbcc471]
  - agent-inspect@6.33.0
  - @agent-inspect/guardrails@6.33.0
  - @agent-inspect/circuit@6.33.0

## 6.32.1

### Patch Changes

- d48cda2: Make the local TraceContract decision report readable offline, with skip links, failed-call event IDs, and a stale-binding banner.
- Updated dependencies [d48cda2]
  - agent-inspect@6.32.1
  - @agent-inspect/circuit@6.32.1
  - @agent-inspect/guardrails@6.32.1

## 6.32.0

### Minor Changes

- d3b2869: Add opt-in strict TraceContract validation, a versioned decision object, and legacy/strict comparison while keeping 6.x JavaScript defaults unchanged.

### Patch Changes

- Updated dependencies [d3b2869]
  - agent-inspect@6.32.0
  - @agent-inspect/circuit@6.32.0
  - @agent-inspect/guardrails@6.32.0

## 6.31.62

### Patch Changes

- 608bbd4: Reject wrong-run, mistimed, and summary-only browser-mcp saved attempt evidence.
- Updated dependencies [608bbd4]
  - agent-inspect@6.31.62
  - @agent-inspect/circuit@6.31.62
  - @agent-inspect/guardrails@6.31.62

## 6.31.61

### Patch Changes

- 5112a98: Reject incomplete, ambiguous, and packet-escaping comparable-cohort evidence.
- Updated dependencies [5112a98]
  - agent-inspect@6.31.61
  - @agent-inspect/circuit@6.31.61
  - @agent-inspect/guardrails@6.31.61

## 6.31.60

### Patch Changes

- bdf78d4: Require parseable tenant commitments before nestjs-tenant consumption can pass.
- Updated dependencies [bdf78d4]
  - agent-inspect@6.31.60
  - @agent-inspect/circuit@6.31.60
  - @agent-inspect/guardrails@6.31.60

## 6.31.59

### Patch Changes

- c366758: Fail refund checks for lookup-after-refund, running above-threshold attempts, reused approval grants, and operation identity conflicts.
- Updated dependencies [c366758]
  - agent-inspect@6.31.59
  - @agent-inspect/circuit@6.31.59
  - @agent-inspect/guardrails@6.31.59

## 6.31.58

### Patch Changes

- 3945ef9: Require same-run request identity and a successful post-action observation before timeout-ledger `pass`/`landed`.
- Updated dependencies [3945ef9]
  - agent-inspect@6.31.58
  - @agent-inspect/circuit@6.31.58
  - @agent-inspect/guardrails@6.31.58

## 6.31.57

### Patch Changes

- 625695f: Preserve requested, configured, and served model identities, fill streamed cache and reasoning counts without replacing totals, and keep the current allow-list verdicts.
- Updated dependencies [625695f]
  - agent-inspect@6.31.57
  - @agent-inspect/guardrails@6.31.57
  - @agent-inspect/circuit@6.31.57

## 6.31.56

### Patch Changes

- d71c72c: Recover nested attempt identity for relationship facts, prefer valid direct fields, and report conflicting attempt numbers without inventing an edge.
- Updated dependencies [d71c72c]
  - agent-inspect@6.31.56
  - @agent-inspect/guardrails@6.31.56
  - @agent-inspect/circuit@6.31.56

## 6.31.55

### Patch Changes

- 28a9d5f: Correct package README examples so eval, guardrails, circuit, Vitest, OpenAI Agents, and harness snippets match the published APIs.
- Updated dependencies [28a9d5f]
  - agent-inspect@6.31.55
  - @agent-inspect/guardrails@6.31.55
  - @agent-inspect/circuit@6.31.55

## 6.31.54

### Patch Changes

- Updated dependencies [41f58a2]
  - agent-inspect@6.31.54
  - @agent-inspect/guardrails@6.31.54
  - @agent-inspect/circuit@6.31.54

## 6.31.53

### Patch Changes

- Updated dependencies [5b0a17c]
  - agent-inspect@6.31.53
  - @agent-inspect/guardrails@6.31.53
  - @agent-inspect/circuit@6.31.53

## 6.31.52

### Patch Changes

- Updated dependencies [7942c0a]
  - agent-inspect@6.31.52
  - @agent-inspect/guardrails@6.31.52
  - @agent-inspect/circuit@6.31.52

## 6.31.51

### Patch Changes

- Updated dependencies [43c6aaa]
  - agent-inspect@6.31.51
  - @agent-inspect/guardrails@6.31.51
  - @agent-inspect/circuit@6.31.51

## 6.31.50

### Patch Changes

- Updated dependencies [f0a0de2]
  - agent-inspect@6.31.50
  - @agent-inspect/guardrails@6.31.50
  - @agent-inspect/circuit@6.31.50

## 6.31.49

### Patch Changes

- Updated dependencies [b46bda4]
  - agent-inspect@6.31.49
  - @agent-inspect/guardrails@6.31.49
  - @agent-inspect/circuit@6.31.49

## 6.31.48

### Patch Changes

- Updated dependencies [067fa45]
  - agent-inspect@6.31.48
  - @agent-inspect/guardrails@6.31.48
  - @agent-inspect/circuit@6.31.48

## 6.31.47

### Patch Changes

- Updated dependencies [336c97a]
  - agent-inspect@6.31.47
  - @agent-inspect/guardrails@6.31.47
  - @agent-inspect/circuit@6.31.47

## 6.31.46

### Patch Changes

- Updated dependencies [a9f3fc9]
  - agent-inspect@6.31.46
  - @agent-inspect/guardrails@6.31.46
  - @agent-inspect/circuit@6.31.46

## 6.31.45

### Patch Changes

- Updated dependencies [563664e]
  - agent-inspect@6.31.45
  - @agent-inspect/guardrails@6.31.45
  - @agent-inspect/circuit@6.31.45

## 6.31.44

### Patch Changes

- Updated dependencies [8cb672f]
  - agent-inspect@6.31.44
  - @agent-inspect/guardrails@6.31.44
  - @agent-inspect/circuit@6.31.44

## 6.31.43

### Patch Changes

- Updated dependencies [3992b94]
  - agent-inspect@6.31.43
  - @agent-inspect/guardrails@6.31.43
  - @agent-inspect/circuit@6.31.43

## 6.31.42

### Patch Changes

- 5cba94f: Align `eval --max-total-tokens` with `check` by projecting finished logical LLM calls via `projectLogicalEvents`, so LangChain start+completion pairs (e.g. total 1500) count as one call instead of failing on the start row (N2).
- Updated dependencies [5cba94f]
  - agent-inspect@6.31.42
  - @agent-inspect/guardrails@6.31.42
  - @agent-inspect/circuit@6.31.42

## 6.31.41

### Patch Changes

- 101a610: Fail closed on configured token budgets when malformed or invalid AgentInspect JSONL rows were discarded while reading (`invalid_persisted_event_rows` and related codes). `check`/`eval --max-total-tokens` no longer pass incomplete evidence after a silent drop (N1).
- Updated dependencies [101a610]
  - agent-inspect@6.31.41
  - @agent-inspect/guardrails@6.31.41
  - @agent-inspect/circuit@6.31.41

## 6.31.40

### Patch Changes

- Updated dependencies [f77a892]
  - agent-inspect@6.31.40
  - @agent-inspect/guardrails@6.31.40
  - @agent-inspect/circuit@6.31.40

## 6.31.39

### Patch Changes

- 3eaa52c: Fail closed on token budgets when usage is not measurable: `createLlmUsageRule` is per-budget (partial `{ cached }` / `{ reasoning }` no longer clears other limits; errored LLM calls without usage are unverifiable), and `eval --max-total-tokens` no longer treats missing usage as zero (#544, #543).
- Updated dependencies [3eaa52c]
  - agent-inspect@6.31.39
  - @agent-inspect/guardrails@6.31.39
  - @agent-inspect/circuit@6.31.39

## 6.31.38

### Patch Changes

- Updated dependencies [61f139b]
  - agent-inspect@6.31.38
  - @agent-inspect/guardrails@6.31.38
  - @agent-inspect/circuit@6.31.38

## 6.31.37

### Patch Changes

- Updated dependencies [aad070b]
  - agent-inspect@6.31.37
  - @agent-inspect/guardrails@6.31.37
  - @agent-inspect/circuit@6.31.37

## 6.31.36

### Patch Changes

- Updated dependencies [4e4d8dc]
  - agent-inspect@6.31.36
  - @agent-inspect/guardrails@6.31.36
  - @agent-inspect/circuit@6.31.36

## 6.31.35

### Patch Changes

- Updated dependencies [3cb8284]
  - agent-inspect@6.31.35
  - @agent-inspect/guardrails@6.31.35
  - @agent-inspect/circuit@6.31.35

## 6.31.34

### Patch Changes

- Updated dependencies [c0726d8]
  - agent-inspect@6.31.34
  - @agent-inspect/guardrails@6.31.34
  - @agent-inspect/circuit@6.31.34

## 6.31.33

### Patch Changes

- Updated dependencies [b2adf03]
  - agent-inspect@6.31.33
  - @agent-inspect/guardrails@6.31.33
  - @agent-inspect/circuit@6.31.33

## 6.31.32

### Patch Changes

- Updated dependencies [d9ab3e9]
  - agent-inspect@6.31.32
  - @agent-inspect/guardrails@6.31.32
  - @agent-inspect/circuit@6.31.32

## 6.31.31

### Patch Changes

- Updated dependencies [1ca1c11]
  - agent-inspect@6.31.31
  - @agent-inspect/guardrails@6.31.31
  - @agent-inspect/circuit@6.31.31

## 6.31.30

### Patch Changes

- Updated dependencies [35923dd]
- Updated dependencies [f1c1752]
- Updated dependencies [f664b85]
  - agent-inspect@6.31.30
  - @agent-inspect/guardrails@6.31.30
  - @agent-inspect/circuit@6.31.30

## 6.31.29

### Patch Changes

- dcd714d: Tighten saved-evidence recipe controls: timeout-ledger same-run/marker/claim coverage, comparable-cohort one-pass reopen verification, and Nest opaque tenant/operation refs.
- Updated dependencies [dcd714d]
  - agent-inspect@6.31.29
  - @agent-inspect/guardrails@6.31.29
  - @agent-inspect/circuit@6.31.29

## 6.31.28

### Patch Changes

- e65e944: Check the broken-agent starter with the typed tool-before-answer order relation, including a reversed path that fails only that relation.
- Updated dependencies [e65e944]
  - agent-inspect@6.31.28
  - @agent-inspect/guardrails@6.31.28
  - @agent-inspect/circuit@6.31.28

## 6.31.27

### Patch Changes

- 473c918: Recompute timeout-ledger verdicts from saved traces so a corrected operation join cannot hide a changed retry amount.
- Updated dependencies [473c918]
  - agent-inspect@6.31.27
  - @agent-inspect/guardrails@6.31.27
  - @agent-inspect/circuit@6.31.27

## 6.31.26

### Patch Changes

- 4dc9588: Record an MCP SDK `isError: true` tool result as a failed outcome without throwing or changing the returned value.
- Updated dependencies [4dc9588]
  - agent-inspect@6.31.26
  - @agent-inspect/guardrails@6.31.26
  - @agent-inspect/circuit@6.31.26

## 6.31.25

### Patch Changes

- 67563a2: Replace serialized stack, errorStack, and stackTrace values under the strict profile, including nested copies, so private message text and absolute paths cannot survive derived strict artifacts while checks still report SAFE.
- Updated dependencies [67563a2]
  - agent-inspect@6.31.25
  - @agent-inspect/guardrails@6.31.25
  - @agent-inspect/circuit@6.31.25

## 6.31.24

### Patch Changes

- 9058e64: Describe MCP runId as an existing local run from the listing tools, and describe find_slowest_path as the legacy alias of get_slowest_path.
- Updated dependencies [9058e64]
  - agent-inspect@6.31.24
  - @agent-inspect/guardrails@6.31.24
  - @agent-inspect/circuit@6.31.24

## 6.31.23

### Patch Changes

- 297b1f1: Compare full retry identity before OTLP length bounding and stamp converter delivery_event_base provenance so long collisions and native manual:/inspect:-shaped IDs cannot silently pass strict retry gates (Prompt A residuals / #484).
- Updated dependencies [297b1f1]
  - agent-inspect@6.31.23
  - @agent-inspect/guardrails@6.31.23
  - @agent-inspect/circuit@6.31.23

## 6.31.22

### Patch Changes

- 3f02b61: Treat native eventIds as opaque for retry redelivery fingerprints, retain conflicting same-ID evidence through tree/export, and surface direct vs nested identity disagreements on OTLP round-trip so source and OTLP strict retry gates agree (Prompt A / #484).
- Updated dependencies [3f02b61]
  - agent-inspect@6.31.22
  - @agent-inspect/guardrails@6.31.22
  - @agent-inspect/circuit@6.31.22

## 6.31.21

### Patch Changes

- 7e385c1: Compose MCP RequestOptions with trace metadata (operation/attempt identity), accept real SDK Client under strict TypeScript, add packed malformed/instrumentation negatives, and collapse identical O05 redelivery for source/OTLP parity at both maxAttempts ceilings.
- Updated dependencies [7e385c1]
  - agent-inspect@6.31.21
  - @agent-inspect/guardrails@6.31.21
  - @agent-inspect/circuit@6.31.21

## 6.31.20

### Patch Changes

- 714475a: Forward MCP SDK RequestOptions (signal/timeout/progress) through wrapMcpClient; distinguish Headsign ADVANCE from COMPLETE; join Keniel receipts to comment+article; harden Roy/Gary/Shola/Navya evidence packets and retryable-error metadata lookup.
- Updated dependencies [714475a]
  - agent-inspect@6.31.20
  - @agent-inspect/guardrails@6.31.20
  - @agent-inspect/circuit@6.31.20

## 6.31.19

### Patch Changes

- 8df3096: Fix residual recovery attemptNumber undercount and invalid result-availability times; promote OTLP agent_inspect.\* identity into workflow metadata on read; harden packed MCP SDK e2e (429/cancel/overlap/readiness); complete keyless Fix-Owes fixture corpus (Om through Thorin, Bezalel invariants).
- Updated dependencies [8df3096]
  - agent-inspect@6.31.19
  - @agent-inspect/guardrails@6.31.19
  - @agent-inspect/circuit@6.31.19

## 6.31.18

### Patch Changes

- c65817e: Fix recovery result-availability ordering and mixed attemptId counting; emit bounded OTLP operation/attempt identity without broad attribute dump; add real MCP SDK packed e2e and Fix-Owes recipe corpus (variable paths, timeout ledger, access disclosure, browser observed outcomes, NestJS tenant, causal failure, headsign, Keniel B8).
- Updated dependencies [c65817e]
  - agent-inspect@6.31.18
  - @agent-inspect/guardrails@6.31.18
  - @agent-inspect/circuit@6.31.18

## 6.31.17

### Patch Changes

- dc9aaf2: Harden sensitive-key complete-marker handling so arbitrary `[REDACTED:…]` / `[HASH:…]` payloads are re-scrubbed (library-emitted markers only), and ship the already-merged Windows `--policy` drive-path fix.
- Updated dependencies [dc9aaf2]
  - agent-inspect@6.31.17
  - @agent-inspect/guardrails@6.31.17
  - @agent-inspect/circuit@6.31.17

## 6.31.16

### Patch Changes

- 7613622: Close 6.31.15 verifier acceptance gaps (C01, C07–C09, C11): exact Promptfoo assertion identity, selected OTLP field compare, Collector NDJSON merge re-import, Elastic live-path rejection/readback stubs, offline integration CI gate, and OpenAI boundary transport controls.
- Updated dependencies [7613622]
  - agent-inspect@6.31.16
  - @agent-inspect/guardrails@6.31.16
  - @agent-inspect/circuit@6.31.16

## 6.31.15

### Patch Changes

- 428f4c9: Stability C11–C12: tested support matrix with pending Docker/Elastic labeled honestly; public and canonical ROADMAP tables reconciled through 6.31.14.
- Updated dependencies [428f4c9]
  - agent-inspect@6.31.15
  - @agent-inspect/guardrails@6.31.15
  - @agent-inspect/circuit@6.31.15

## 6.31.14

### Patch Changes

- 2bb5c1d: Stability C07–C09: exact OTLP transport identity comparator; Collector and Elastic verifiers use structured span identity checks and honest offline/stub controls (actual Docker/Elastic remain pending where not executed).
- Updated dependencies [2bb5c1d]
  - agent-inspect@6.31.14
  - @agent-inspect/guardrails@6.31.14
  - @agent-inspect/circuit@6.31.14

## 6.31.13

### Patch Changes

- be67c1b: Stability C04–C06: prefer explicit RUN start/end/duration in tree summaries; exclude OUTCOME from execution-step counts and slowest ranking; bounded recursive OTLP AnyValue/int64/uint64 producer validation.
- Updated dependencies [be67c1b]
  - agent-inspect@6.31.13
  - @agent-inspect/guardrails@6.31.13
  - @agent-inspect/circuit@6.31.13

## 6.31.12

### Patch Changes

- 31d187e: Stability C00–C03: reconcile release-state tables to 6.31.11; Promptfoo recipe/reviewer-kit verifier freshness and exact matrix identity; strict nested suite config (no string/typo coercion); OpenAI Node recipe runs SDK create inside inspector.llm with RequestOptions and distinct HTTP vs completion IDs.
- Updated dependencies [31d187e]
  - agent-inspect@6.31.12
  - @agent-inspect/guardrails@6.31.12
  - @agent-inspect/circuit@6.31.12

## 6.31.11

### Patch Changes

- 7180204: C06–C13 suite/capture trust follow-through: explain logical lifecycle counts; TraceCheckSummary rule-status totals and Execution wording in `what`; mock OpenAI Node chat.completions recipe; suite `expect` for semantic failures; Nest Evidence v2 docs; skip exact `[REDACTED]` key-noise in `@agent-inspect/redact`; additive Evidence `inputs` provenance bindings; bounded consumer smoke (disk reread + evidence verify).
- Updated dependencies [7180204]
  - agent-inspect@6.31.11
  - @agent-inspect/guardrails@6.31.11
  - @agent-inspect/circuit@6.31.11

## 6.31.10

### Patch Changes

- 1327356: Return actionable diagnostics for reversed evaluateTraceContract arguments and warn (without throwing) when inspectRun is passed an unsupported writer option, pointing callers at createInspector({ writer }).
- Updated dependencies [1327356]
  - agent-inspect@6.31.10
  - @agent-inspect/guardrails@6.31.10
  - @agent-inspect/circuit@6.31.10

## 6.31.9

### Patch Changes

- f71ec7e: Fail closed when suite cases declare no effective assertions or unknown selectors, wire eval.requireSuccess and related eval controls into real check rules, and share AsyncLocalStorage across packed CJS root and /advanced entrypoints so guarded wrappers see the active run context.
- Updated dependencies [f71ec7e]
  - agent-inspect@6.31.9
  - @agent-inspect/guardrails@6.31.9
  - @agent-inspect/circuit@6.31.9

## 6.31.8

### Patch Changes

- 5bbe8c0: Restore CLI export lifecycle coalescing for schema 0.1 nested tools, map adapter modelId/source/fractional duration on OTLP export, keep OTLP parent lookup trace-scoped, strengthen producer validation, and make Promptfoo/Collector/Elastic recipe verifiers honest.
- Updated dependencies [5bbe8c0]
  - agent-inspect@6.31.8
  - @agent-inspect/guardrails@6.31.8
  - @agent-inspect/circuit@6.31.8

## 6.31.7

### Patch Changes

- Updated dependencies [3f7abb5]
- Updated dependencies [3f7abb5]
  - agent-inspect@6.31.7
  - @agent-inspect/guardrails@6.31.7
  - @agent-inspect/circuit@6.31.7

## 6.31.6

### Patch Changes

- Updated dependencies [416869f]
  - agent-inspect@6.31.6
  - @agent-inspect/guardrails@6.31.6
  - @agent-inspect/circuit@6.31.6

## 6.31.5

### Patch Changes

- Updated dependencies [909ea70]
  - agent-inspect@6.31.5
  - @agent-inspect/guardrails@6.31.5
  - @agent-inspect/circuit@6.31.5

## 6.31.4

### Patch Changes

- Updated dependencies [fc7e7ad]
- Updated dependencies [fc7e7ad]
- Updated dependencies [98e0f30]
  - agent-inspect@6.31.4
  - @agent-inspect/guardrails@6.31.4
  - @agent-inspect/circuit@6.31.4

## 6.31.3

### Patch Changes

- Updated dependencies [883f965]
  - agent-inspect@6.31.3
  - @agent-inspect/guardrails@6.31.3
  - @agent-inspect/circuit@6.31.3

## 6.31.2

### Patch Changes

- Updated dependencies [520c7c3]
  - agent-inspect@6.31.2
  - @agent-inspect/guardrails@6.31.2
  - @agent-inspect/circuit@6.31.2

## 6.31.1

### Patch Changes

- Updated dependencies [11a0159]
  - agent-inspect@6.31.1
  - @agent-inspect/guardrails@6.31.1
  - @agent-inspect/circuit@6.31.1

## 6.31.0

### Patch Changes

- Updated dependencies [11a8b90]
  - agent-inspect@6.31.0
  - @agent-inspect/guardrails@6.31.0
  - @agent-inspect/circuit@6.31.0

## 6.30.0

### Patch Changes

- Updated dependencies [094854f]
  - agent-inspect@6.30.0
  - @agent-inspect/guardrails@6.30.0
  - @agent-inspect/circuit@6.30.0

## 6.29.6

### Patch Changes

- Updated dependencies [129f45a]
  - agent-inspect@6.29.6
  - @agent-inspect/guardrails@6.29.6
  - @agent-inspect/circuit@6.29.6

## 6.29.5

### Patch Changes

- Updated dependencies [3e8750f]
  - agent-inspect@6.29.5
  - @agent-inspect/circuit@6.29.5
  - @agent-inspect/guardrails@6.29.5

## 6.29.4

### Patch Changes

- Updated dependencies [d7a3801]
  - agent-inspect@6.29.4
  - @agent-inspect/guardrails@6.29.4
  - @agent-inspect/circuit@6.29.4

## 6.29.3

### Patch Changes

- Updated dependencies [cf87bc9]
  - agent-inspect@6.29.3
  - @agent-inspect/guardrails@6.29.3
  - @agent-inspect/circuit@6.29.3

## 6.29.2

### Patch Changes

- Updated dependencies [555052d]
  - agent-inspect@6.29.2
  - @agent-inspect/guardrails@6.29.2
  - @agent-inspect/circuit@6.29.2

## 6.29.1

### Patch Changes

- d723406: Post-6.29 hardening: regex-free redaction policy, OTLP GenAI declared-vs-emitted honesty, recovery fail-closed contracts, AI SDK overlap/close terminalization (open rows only), Evidence refuse unsafe expected/oneOf values with bind-before-HTML packaging, and CLI/recipe DX for anyOf vs retry paths.
- Updated dependencies [d723406]
  - agent-inspect@6.29.1
  - @agent-inspect/guardrails@6.29.1
  - @agent-inspect/circuit@6.29.1

## 6.29.0

### Patch Changes

- Updated dependencies [0e5732e]
  - agent-inspect@6.29.0
  - @agent-inspect/guardrails@6.29.0
  - @agent-inspect/circuit@6.29.0

## 6.28.0

### Minor Changes

- 228b4df: Package resolved TraceContract / check-preset snapshots into Evidence v2 (`contract.resolved.json`) with digest binding to check results, honest partial/unavailable status for custom rules, and verify support — no signing or trusted-time claims (schema stays 1.0).

### Patch Changes

- Updated dependencies [228b4df]
  - agent-inspect@6.28.0
  - @agent-inspect/guardrails@6.28.0
  - @agent-inspect/circuit@6.28.0

## 6.27.0

### Minor Changes

- 0f7c2e1: Bounded safe recovery contracts: additive TraceContract `retry.operations[]` oracles (read-first `retrieve_policy`), ADR-0011, and flagship recipe. Schema remains 1.0; AgentInspect still does not execute retries.

### Patch Changes

- Updated dependencies [0f7c2e1]
  - agent-inspect@6.27.0
  - @agent-inspect/guardrails@6.27.0
  - @agent-inspect/circuit@6.27.0

## 6.26.0

### Minor Changes

- ec2ebbf: Outcome-aware behavioral sessions: `--preset behavioral-session` scores OUTCOME events without collapsing graceful tool errors into run failure, plus a synthetic MCP dual-axis recipe (#362).

### Patch Changes

- Updated dependencies [ec2ebbf]
  - agent-inspect@6.26.0
  - @agent-inspect/guardrails@6.26.0
  - @agent-inspect/circuit@6.26.0

## 6.25.1

### Patch Changes

- ca0ce77: Fix retry fail-open on error→success (identity-based retry classification, chronological fallback/recovery rules) and preflight the omitted-payload 1 MiB bound before copying oversized inputs.
- Updated dependencies [ca0ce77]
  - agent-inspect@6.25.1
  - @agent-inspect/guardrails@6.25.1
  - @agent-inspect/circuit@6.25.1

## 6.25.0

### Patch Changes

- 7750198: Stability baseline: freeze support/docs posture through 6.25.x, refresh packed-matrix honesty, and add property-style tool-argument safety checks.
- Updated dependencies [7750198]
  - agent-inspect@6.25.0
  - @agent-inspect/guardrails@6.25.0
  - @agent-inspect/circuit@6.25.0

## 6.24.0

### Patch Changes

- 2fa9d46: Production adoption distribution: lifecycle guidance, init/doctor CLI docs, gate compact JSON and GitHub annotations, VS Code Marketplace deferral confirmed.
- Updated dependencies [2fa9d46]
  - agent-inspect@6.24.0
  - @agent-inspect/guardrails@6.24.0
  - @agent-inspect/circuit@6.24.0

## 6.23.0

### Patch Changes

- 97b962f: Structured control contracts: JSON Pointer tool-argument checks, mixed orderRules, declared-versus-enforced controls, and retry/side-effect safety.
- Updated dependencies [97b962f]
  - agent-inspect@6.23.0
  - @agent-inspect/guardrails@6.23.0
  - @agent-inspect/circuit@6.23.0

## 6.22.0

### Patch Changes

- 155acb8: Cross-runtime causal fidelity: mapping ledgers, typed relationship facts on TraceFacts, operation/attempt identity metadata, omitted-payload digests, W3C MCP propagation + guardrail refusal recipes (#331).
- Updated dependencies [155acb8]
  - agent-inspect@6.22.0
  - @agent-inspect/guardrails@6.22.0
  - @agent-inspect/circuit@6.22.0

## 6.21.0

### Patch Changes

- 9d6a24f: Actor-scoped TraceContracts (`scope` selectors) and structural observation provenance (`observations.requireProvenance`) for multi-agent precision (#320/#321). Includes planner/verifier recipe.
- Updated dependencies [9d6a24f]
  - agent-inspect@6.21.0
  - @agent-inspect/guardrails@6.21.0
  - @agent-inspect/circuit@6.21.0

## 6.20.0

### Patch Changes

- Updated dependencies [43a4481]
  - agent-inspect@6.20.0
  - @agent-inspect/guardrails@6.20.0
  - @agent-inspect/circuit@6.20.0

## 6.19.1

### Patch Changes

- e23b94b: 6.19.1 trust restoration: redact free-text credentials in persisted error messages before disk, refresh shipped docs to match 6.19.0 reality, and enforce all 18 fixed-group package READMEs (including root `agent-inspect`) via `package-readmes:check`.
- Updated dependencies [e23b94b]
  - agent-inspect@6.19.1
  - @agent-inspect/circuit@6.19.1
  - @agent-inspect/guardrails@6.19.1

## 6.19.0

### Minor Changes

- 07358f2: Add custom TraceReader authoring guidance with a synthetic foreign-session recipe, additive derived failure roles on TraceFacts (MCP/Evidence counts), architectural-intent interop docs/recipe, and bounded priorContextReferences convention.

### Patch Changes

- Updated dependencies [07358f2]
  - agent-inspect@6.19.0
  - @agent-inspect/circuit@6.19.0
  - @agent-inspect/guardrails@6.19.0

## 6.18.0

### Minor Changes

- 4a1cd87: Bounded `preview` capture parity across official framework adapters through one shared helper (#311).

  `@agent-inspect/ai-sdk` and `@agent-inspect/openai-agents` previously accepted `capture: "preview"` and fell back to metadata-only with an `AI_ADAPTER_PREVIEW_NOT_AVAILABLE` warning. Both now persist bounded `*Preview` attributes, and `@agent-inspect/langchain` resolves its existing preview support through the same helper, so `capture`, `redactionProfile`, `maxPreviewChars`, and `onDiagnostic` mean the same thing in every adapter. A cross-adapter conformance matrix enforces the contract.

  Redaction runs on the structured value before a preview string is persisted, `maxPreviewChars` is a hard bound that the `share` and `strict` profiles cap further, and cycles, bigints, and throwing getters are handled without throwing into the traced application. Capture diagnostics are stable: `AI_CAPTURE_FIELD_UNAVAILABLE`, `AI_CAPTURE_PREVIEW_TRUNCATED`, and `AI_CAPTURE_PREVIEW_REDACTED`, reported through `onDiagnostic` and counted in `getDiagnostics().capture`.

  `metadata-only` remains the default and stays silent, there is no full-content capture mode, no network I/O is added, and the helper ships on the existing `agent-inspect/advanced` subpath rather than the root API. Preview redaction is key-based and bounded — it is not a sanitization guarantee for secrets embedded in free text.

- ba794e1: Add a no-key packed-consumer golden path for `@agent-inspect/ai-sdk` (`scripts/packed-ai-sdk-e2e.mjs`) and wire it into `pack:smoke` (#307, #213).
- 4fcee12: Render `view --errors-only` as a pruned human error tree (ancestors + failed nodes) while keeping `--errors-only --json` as the filtered event list (#330).
- 63b9606: Improve the broken-agent starter so good and regression paths return the same final answer while TraceContract trajectory checks PASS vs FAIL (`prove-same-output-wrong-path.mjs`).

### Patch Changes

- Updated dependencies [4a1cd87]
- Updated dependencies [ba794e1]
- Updated dependencies [4fcee12]
- Updated dependencies [8c65ee5]
- Updated dependencies [63b9606]
  - agent-inspect@6.18.0
  - @agent-inspect/circuit@6.18.0
  - @agent-inspect/guardrails@6.18.0

## 6.17.8

### Patch Changes

- ddea9ea: Strictly validate `clean --keep` as a complete positive decimal integer token before planning deletions, so malformed values like `1.5`, `1e2`, or `10oops` fail closed instead of partial-parsing (#339, #340).
- b855436: Clarify `doctor` remediations with doc links for packed-consumer install mistakes, and land contributor regression coverage for packed-adapter golden paths, TraceFacts schema parity, and MCP protocol-state fixtures (#296, #305, #294, #302).
- 18941d0: Treat trace-derived MCP content as untrusted application data: advertise `instructions` on initialize, warn on trace-bearing tool descriptions, and add adversarial no-execution coverage (#344).
- Updated dependencies [ddea9ea]
- Updated dependencies [b855436]
- Updated dependencies [18941d0]
  - agent-inspect@6.17.8
  - @agent-inspect/circuit@6.17.8
  - @agent-inspect/guardrails@6.17.8

## 6.17.7

### Patch Changes

- f66c77a: Align high-confidence key/value credential redaction with verify-safe `key-value-secret` detection (for example `internal_token=<credential>`), keep path findings review-only, and document that redact remains best-effort (#327).
- 4d617f5: Clarify that `observe()` records only the top-level run boundary (no invented `step_*` events), and accept `check --forbid-tool` as a compatibility alias for `--forbidden-tool`.
- 0f4ada3: Fix `search --name` + `--status` so run-level filters are applied conjunctively and status-only hits no longer bypass a non-matching name (#323). Unblock CI after Vitest 3 coverage hangs: serialize local `npm install` in compat fixtures, exclude those suites from coverage workers, and run them as a separate non-coverage CI step.
- Updated dependencies [f66c77a]
- Updated dependencies [4d617f5]
- Updated dependencies [0f4ada3]
  - agent-inspect@6.17.7
  - @agent-inspect/circuit@6.17.7
  - @agent-inspect/guardrails@6.17.7

## 6.17.6

### Patch Changes

- 075dc87: Security containment: enforce Studio ingest byte limits, reject symlinks, stream and atomically stage imports (bundle / file-drop / GitHub / HTTP), remediate Vitest/nanoid and website/example advisories, add the default-workflow no-egress harness (#225), lock the published API surface snapshot (#211), correct Evidence format docs (no signing; required sourceHashes), and extend free-text redaction residual coverage.
- Updated dependencies [075dc87]
  - agent-inspect@6.17.6
  - @agent-inspect/circuit@6.17.6
  - @agent-inspect/guardrails@6.17.6

## 6.17.5

### Patch Changes

- 093811b: Harden deterministic TraceContract / check gates against fail-open empty configs (rule execution evidence, unique order IDs, requiredOrder implies presence, tool policy includes running invocations, ObservedOutcome requireAny), map #308–#311 release ownership, and make demo:verify / pack:smoke validation cross-platform without unnecessary shell invocation.
- Updated dependencies [093811b]
  - agent-inspect@6.17.5
  - @agent-inspect/circuit@6.17.5
  - @agent-inspect/guardrails@6.17.5

## 6.17.4

### Patch Changes

- Updated dependencies [c4b0f03]
  - agent-inspect@6.17.4
  - @agent-inspect/guardrails@6.17.4
  - @agent-inspect/circuit@6.17.4

## 6.17.3

### Patch Changes

- 737bb03: Docs updates (README mark/loop, case-study template, Evidence retention guidance, support reproduction), TraceFacts/Evidence/OTLP/CLI regression tests, and exclude the RUN boundary from `run.slowestNode`.
- Updated dependencies [737bb03]
  - agent-inspect@6.17.3
  - @agent-inspect/circuit@6.17.3
  - @agent-inspect/guardrails@6.17.3

## 6.17.2

### Patch Changes

- a7a7ea8: Union CLI check shorthands with preset select, resolve nested v0.1 LLM metadata in checks, and present Debug / Prevent / Share with curated showcase media.
- Updated dependencies [a7a7ea8]
  - agent-inspect@6.17.2
  - @agent-inspect/circuit@6.17.2
  - @agent-inspect/guardrails@6.17.2

## 6.17.1

### Patch Changes

- 1904f50: Add public-safe LangGraph case study, use-case pages, demo Evidence samples (`pnpm demo:generate` / `demo:verify`), and fix `bundle verify --json` under the parent bundle command.
- Updated dependencies [1904f50]
  - agent-inspect@6.17.1
  - @agent-inspect/circuit@6.17.1
  - @agent-inspect/guardrails@6.17.1

## 6.17.0

### Minor Changes

- 3294db3: Add check presets (`trajectory` / `safety` / `comprehensive`), local Evidence-on-failure flags for `check`/`gate`, and `bundle open` for verified local Evidence HTML.

### Patch Changes

- Updated dependencies [3294db3]
  - agent-inspect@6.17.0
  - @agent-inspect/circuit@6.17.0
  - @agent-inspect/guardrails@6.17.0

## 6.16.2

### Patch Changes

- dab486a: Canonical docs website pipeline: load docs pages from repository Markdown via a content manifest and react-markdown renderer; remove the hand-maintained doc-content switch. Website-only dependency additions; no schema or runtime product change.
- Updated dependencies [dab486a]
  - agent-inspect@6.16.2
  - @agent-inspect/guardrails@6.16.2
  - @agent-inspect/circuit@6.16.2

## 6.16.1

### Patch Changes

- 9aa0a80: Repository health and public-truth patch: permanent roadmap/active-plan structure, aggressive cleanup of archives/trains/proposals, ADRs, package-docs manifest, and repo:health CI gate. Docs/validators only — no schema or runtime product change.
- Updated dependencies [9aa0a80]
  - agent-inspect@6.16.1
  - @agent-inspect/guardrails@6.16.1
  - @agent-inspect/circuit@6.16.1

## 6.16.0

### Minor Changes

- 5a62e84: Evidence-first CI launch candidate: moderate + deep-swarm golden check→gate→Evidence paths, pack:smoke wiring, and local MCP/CI walkthrough docs. No schema break; no new packages; no default network.

### Patch Changes

- Updated dependencies [5a62e84]
  - agent-inspect@6.16.0
  - @agent-inspect/guardrails@6.16.0
  - @agent-inspect/circuit@6.16.0

## 6.15.0

### Minor Changes

- e70e3be: LangGraph fidelity classes A–E and persisted-trace developer APIs: relationship conformance, scaffolding diagnostics, openTraceFile/Directory/Text, TraceFacts/TraceContract conveniences, and stable AI\_\* remediation codes. No schema break; no new packages; no default network.

### Patch Changes

- Updated dependencies [e70e3be]
  - agent-inspect@6.15.0
  - @agent-inspect/guardrails@6.15.0
  - @agent-inspect/circuit@6.15.0

## 6.14.2

### Patch Changes

- 4850b62: Swarm relationship and safety precision: fix self-parent capture/ordering, normalize legacy self-edges, cycle-safe trees, and stop treating token-configuration fields as credentials.
- Updated dependencies [4850b62]
  - agent-inspect@6.14.2
  - @agent-inspect/guardrails@6.14.2
  - @agent-inspect/circuit@6.14.2

## 6.14.1

### Patch Changes

- 44f80dd: Public positioning and AI discoverability patch: align README/docs/website/package metadata with shipped 6.14 TraceFacts, Evidence, MCP, and experimental matchers; add llms/AI manifests, Agent Skill, and public-truth validators. Docs and presentation only — no schema/runtime change.
- Updated dependencies [44f80dd]
  - agent-inspect@6.14.1
  - @agent-inspect/guardrails@6.14.1
  - @agent-inspect/circuit@6.14.1

## 6.14.0

### Patch Changes

- Updated dependencies [52a3e23]
  - agent-inspect@6.14.0
  - @agent-inspect/guardrails@6.14.0
  - @agent-inspect/circuit@6.14.0

## 6.13.0

### Patch Changes

- Updated dependencies [2b7bbdf]
  - agent-inspect@6.13.0
  - @agent-inspect/guardrails@6.13.0
  - @agent-inspect/circuit@6.13.0

## 6.12.2

### Patch Changes

- Updated dependencies [a3c0daa]
  - agent-inspect@6.12.2
  - @agent-inspect/guardrails@6.12.2
  - @agent-inspect/circuit@6.12.2

## 6.12.1

### Patch Changes

- Updated dependencies [2a53751]
  - agent-inspect@6.12.1
  - @agent-inspect/guardrails@6.12.1
  - @agent-inspect/circuit@6.12.1

## 6.12.0

### Minor Changes

- 3ee1692: Consolidation and stable launch candidate: positioning/portfolio tiers, install kits, honest packed/native/MCP matrices, PARTIAL design-partner trial worksheets, package maintenance audit (keep fixed group through v6), comparison/interop handoff, and launch demo checklist. No schema break; no new packages; no default upload; trial results not fabricated.

### Patch Changes

- Updated dependencies [3ee1692]
  - agent-inspect@6.12.0
  - @agent-inspect/guardrails@6.12.0
  - @agent-inspect/circuit@6.12.0

## 6.11.0

### Minor Changes

- 1b5d5d8: Local coding-agent debug loop: MCP server executable, protocol hardening, curated flagship read-only tools, first-causal-failure engine, safe evidence/contract tools, client configure CLI, Cursor/Claude/Codex/Gemini instructions, no-key debug-loop recipe, protocol/privacy conformance corpus, and packed MCP consumer smoke. No schema break; no new root/core dependencies; local stdio only; redaction defaults not weakened.

### Patch Changes

- Updated dependencies [1b5d5d8]
  - agent-inspect@6.11.0
  - @agent-inspect/guardrails@6.11.0
  - @agent-inspect/circuit@6.11.0

## 6.10.0

### Minor Changes

- 3d21e87: Portable Evidence v2: versioned evidence.json manifest (independent of trace schema), self-contained evidence.html with tree/timeline/causal/contract/diff/safety views, directory/html/zip bundle formats, bundle verify, CI artifacts/reporter evidence kind, XSS/a11y corpus, and packed E2E. No schema break; no new root/core dependencies; no default network upload; redaction defaults not weakened.

### Patch Changes

- Updated dependencies [3d21e87]
  - agent-inspect@6.10.0
  - @agent-inspect/guardrails@6.10.0
  - @agent-inspect/circuit@6.10.0

## 6.9.0

### Minor Changes

- 627f5f4: Safety precision and share policy: additive finding taxonomy, path-aware raw-content and detector precision, framework metadata sensitivity, source-vs-artifact verify-safe/bundle/MCP gating, --explain, and local override docs. No schema break; no new root/core dependencies; no default network upload; defaults not weakened.

### Patch Changes

- Updated dependencies [627f5f4]
  - agent-inspect@6.9.0
  - @agent-inspect/guardrails@6.9.0
  - @agent-inspect/circuit@6.9.0

## 6.8.0

### Minor Changes

- 69b6515: LangGraph fidelity contract for `@agent-inspect/langchain`: per-invocation lifecycle, callback reuse isolation, conservative parent reconciliation, synthetic semantic groups, tool identity fields, persist-by-intent, flush/finalize/close, and bounded diagnostics. Includes no-provider LangGraph coverage and NestJS/swarm recipes. No schema break; no new root/core dependencies; no default network upload.

### Patch Changes

- Updated dependencies [69b6515]
  - agent-inspect@6.8.0
  - @agent-inspect/guardrails@6.8.0
  - @agent-inspect/circuit@6.8.0

## 6.7.5

### Patch Changes

- 5c4197f: Consumer and DX reliability: doctor resolves packages via entry (not package.json exports); Studio/index bump better-sqlite3 to 12.11.1 with lazy native load; LangChain omits absolute traceDir from attrs; Jest diagnoses missing trace associations; CLI output/profile aliases; NestJS/LangGraph env-gated recipe.
- Updated dependencies [5c4197f]
  - agent-inspect@6.7.5
  - @agent-inspect/guardrails@6.7.5
  - @agent-inspect/circuit@6.7.5

## 6.7.4

### Patch Changes

- ab2ad83: Real-integration blocker patch: standalone LangGraph-shaped callback runs complete via active lifecycle; CLI shorthand check flags auto-select their rules; human tool display names; shared step labels and newest-first search; cross-command run-status golden; synthetic LangGraph fixtures; publish prior RUN-lifecycle and stats label fixes.
- Updated dependencies [ab2ad83]
  - agent-inspect@6.7.4
  - @agent-inspect/guardrails@6.7.4
  - @agent-inspect/circuit@6.7.4

## 6.7.3

### Patch Changes

- Updated dependencies [ac6747d]
  - agent-inspect@6.7.3
  - @agent-inspect/guardrails@6.7.3
  - @agent-inspect/circuit@6.7.3

## 6.7.2

### Patch Changes

- Updated dependencies [9c1f54c]
  - agent-inspect@6.7.2
  - @agent-inspect/guardrails@6.7.2
  - @agent-inspect/circuit@6.7.2

## 6.7.1

### Patch Changes

- Updated dependencies [dea3d91]
  - agent-inspect@6.7.1
  - @agent-inspect/guardrails@6.7.1
  - @agent-inspect/circuit@6.7.1

## 6.7.0

### Patch Changes

- Updated dependencies [5766d50]
  - agent-inspect@6.7.0

## 6.6.1

### Patch Changes

- Updated dependencies [5766d50]
  - agent-inspect@6.6.1

## 6.6.0

### Patch Changes

- Updated dependencies [5766d50]
  - agent-inspect@6.6.0

## 6.5.0

### Patch Changes

- Updated dependencies [e48a964]
  - agent-inspect@6.5.0

## 6.4.1

### Patch Changes

- Updated dependencies [7e832d7]
  - agent-inspect@6.4.1

## 6.4.0

### Patch Changes

- Updated dependencies [f2039d6]
  - agent-inspect@6.4.0

## 6.3.0

### Patch Changes

- Updated dependencies [4850e38]
  - agent-inspect@6.3.0

## 6.2.0

### Patch Changes

- Updated dependencies [2de83f6]
  - agent-inspect@6.2.0

## 6.1.0

### Minor Changes

- v6.1.0 client-hosted ingestion for @agent-inspect/studio: file-drop, GitHub artifact import, optional HTTP ingest with token validation, and manual bundle upload. All ingest channels disabled by default; self-hosted only.

### Patch Changes

- Updated dependencies
  - agent-inspect@6.1.0
  - @agent-inspect/guardrails@6.1.0
  - @agent-inspect/circuit@6.1.0

## 6.0.0

### Patch Changes

- Updated dependencies
  - agent-inspect@6.0.0

## 5.4.0

### Patch Changes

- Updated dependencies [31d5324]
  - agent-inspect@5.4.0

## 5.3.0

### Patch Changes

- Updated dependencies [165b1dc]
  - agent-inspect@5.3.0

## 5.2.0

### Patch Changes

- Updated dependencies [52c2539]
  - agent-inspect@5.2.0

## 5.1.0

### Patch Changes

- Updated dependencies [44e9684]
  - agent-inspect@5.1.0

## 5.0.0

### Patch Changes

- Updated dependencies [c5e3b16]
  - agent-inspect@4.5.0

## 4.4.0

### Patch Changes

- Updated dependencies [42635d8]
  - agent-inspect@4.4.0

## 4.3.0

### Patch Changes

- Updated dependencies [8a21bce]
  - agent-inspect@4.3.0

## 4.2.0

### Minor Changes

- Align the linked package suite to 4.2.0. No behavior changes in these packages; keeps published versions consistent with the v4.2 sessions and activity release.

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @agent-inspect/guardrails@4.2.0
  - @agent-inspect/circuit@4.2.0
  - agent-inspect@4.2.0

## 4.1.0

### Minor Changes

- Align the linked package suite to 4.1.0. No behavior changes in these packages; this keeps the published versions consistent with the v4.1 optional local index release.

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @agent-inspect/guardrails@4.1.0
  - @agent-inspect/circuit@4.1.0
  - agent-inspect@4.1.0

## 4.0.0

### Patch Changes

- Linked release: version aligned to `agent-inspect` 4.0.0 (local trace workspace). No behavior changes in this package.
- Updated dependencies
- Updated dependencies [dc4297b]
  - @agent-inspect/guardrails@4.0.0
  - @agent-inspect/circuit@4.0.0
  - agent-inspect@4.0.0

## 3.5.5

### Patch Changes

- 822da6c: Fix npm README images: use absolute raw GitHub SVG URLs with sanitize=true so the product-loop diagram and logos render on npmjs.com. Harden readme-product-loop.svg for sanitizer compatibility. Docs-only; no runtime API changes.
- Updated dependencies [822da6c]
  - agent-inspect@3.5.5
  - @agent-inspect/guardrails@3.5.5
  - @agent-inspect/circuit@3.5.5

## 3.5.4

### Patch Changes

- 1ffe989: v3.5.4 README adoption polish: centered brand header, product-loop visual, npm package files for linked docs/assets. Docs-only; no runtime API changes.
- Updated dependencies [1ffe989]
  - agent-inspect@3.5.4
  - @agent-inspect/guardrails@3.5.4
  - @agent-inspect/circuit@3.5.4

## 3.5.3

### Patch Changes

- 05546b5: v3.5.3 docs hygiene: lean docs index, archive stale files, remove unavailable hero SVG from npm package files. Docs-only.
- Updated dependencies [05546b5]
  - agent-inspect@3.5.3
  - @agent-inspect/guardrails@3.5.3
  - @agent-inspect/circuit@3.5.3

## 3.5.2

### Patch Changes

- 14d4ccc: v3.5.2 adoption demo kit: DEMO-SCRIPT, PITCH, Show HN draft, video script, SCREENSHOTS diagram index. Docs-only.
- Updated dependencies [14d4ccc]
  - agent-inspect@3.5.2
  - @agent-inspect/guardrails@3.5.2
  - @agent-inspect/circuit@3.5.2

## 3.5.1

### Patch Changes

- af17d04: v3.5.1 adoption polish: root README and npm presentation, package READMEs, adoption docs, link/tarball hygiene. Docs-only; no runtime API changes.
- Updated dependencies [af17d04]
  - agent-inspect@3.5.1
  - @agent-inspect/guardrails@3.5.1
  - @agent-inspect/circuit@3.5.1

## 3.5.0

### Minor Changes

- 71e94de: v3.5 adoption kit: ADOPTION guide, demo scripts, design partner kit, starter polish, comparison refresh, post-v3.5 handoff.

### Patch Changes

- Updated dependencies [71e94de]
  - agent-inspect@3.5.0
  - @agent-inspect/guardrails@3.5.0
  - @agent-inspect/circuit@3.5.0

## 3.4.0

### Minor Changes

- 2fef104: v3.4 performance hardening: scale warnings, optional index CLI, stall/timeout check rules, performance and streaming docs.

### Patch Changes

- Updated dependencies [2fef104]
  - agent-inspect@3.4.0
  - @agent-inspect/guardrails@3.4.0
  - @agent-inspect/circuit@3.4.0

## 3.3.0

### Minor Changes

- eaf8549: v3.3 VS Code surface: read-only extension scaffold, trace explorer, CLI-backed review commands, doctor output channel, adoption docs.

### Patch Changes

- Updated dependencies [eaf8549]
  - agent-inspect@3.3.0
  - @agent-inspect/guardrails@3.3.0
  - @agent-inspect/circuit@3.3.0

## 3.2.0

### Minor Changes

- 80f8f30: v3.2 framework adoption pack: AI SDK and OpenAI Agents local-only guides, NestJS harness path, Mastra RFC (deferred), adapter conformance evidence refresh.

### Patch Changes

- Updated dependencies [80f8f30]
  - agent-inspect@3.2.0
  - @agent-inspect/guardrails@3.2.0
  - @agent-inspect/circuit@3.2.0

## 3.1.0

### Minor Changes

- 70f3fb2: v3.1 adoption train: public `@agent-inspect/harness`, `agent-inspect init` and `doctor` commands, adoption starters, and onboarding docs.

### Patch Changes

- Updated dependencies [70f3fb2]
  - agent-inspect@3.1.0
  - @agent-inspect/guardrails@3.1.0
  - @agent-inspect/circuit@3.1.0

## 3.0.0

### Major Changes

- a1f743f: v3.0 extension contracts: `@agent-inspect/adapter-sdk` with registration, conformance, privacy helpers, transform/renderer contracts, optional rebuildable indexer, and community extension registry documentation. Linked major semver bump; persisted trace schema 1.0 unchanged.

### Patch Changes

- Updated dependencies [a1f743f]
  - agent-inspect@3.0.0
  - @agent-inspect/guardrails@3.0.0
  - @agent-inspect/circuit@3.0.0

## 2.6.0

### Minor Changes

- 57efe08: Release v2.6.0 with optional localhost viewer and read-only MCP server surfaces.

  This train adds `@agent-inspect/viewer`, `agent-inspect serve`, `@agent-inspect/mcp-server` read-only trace tools, and defers IDE extension until post-v2.6 demand review. All optional surfaces are read-only with share-profile defaults.

### Patch Changes

- Updated dependencies [57efe08]
  - agent-inspect@2.6.0
  - @agent-inspect/guardrails@2.6.0
  - @agent-inspect/circuit@2.6.0

## 2.5.0

### Minor Changes

- 11edf90: Release v2.5.0 with deterministic guardrails and circuit utilities.

  This train adds `@agent-inspect/guardrails` and `@agent-inspect/circuit`, optional `check --guardrails` / `check --circuit` flags, eval safety rule factories, and recipes. No compliance claims, no remote policy engine, and no default enforcement.

### Patch Changes

- Updated dependencies [11edf90]
  - agent-inspect@2.5.0
  - @agent-inspect/guardrails@2.5.0
  - @agent-inspect/circuit@2.5.0

## 2.4.0

### Minor Changes

- 483168d: Release v2.4.0 with sessions workflow navigation and MCP client telemetry.

  This train adds multi-run session indexing on `agent-inspect/advanced`, `sessions` / `session` CLI, session-aware `search` and `check`, and the new `@agent-inspect/mcp` package for local MCP client `tools/list` and `tools/call` tracing. No schema break, no MCP gateway/server, and no default network behavior.

### Patch Changes

- Updated dependencies [483168d]
  - agent-inspect@2.4.0

## 2.3.0

### Minor Changes

- 22cad5a: Release v2.3.0 with hardened framework adapter paths.

  This train strengthens the official AI SDK, OpenAI Agents JS, and LangChain/LangGraph integrations with no-network fixtures, clearer local-only defaults, adapter conformance evidence, and adoption-ready recipes. Mastra and NestJS framework packages remain demand-gated; NestJS stays on the structured-log ingestion recipe path for this release.

### Patch Changes

- Updated dependencies [22cad5a]
  - agent-inspect@2.3.0

## 2.2.0

### Minor Changes

- efb3fef: Release v2.2.0 with local test reporter artifacts and CI summaries.

  Adds the public optional `@agent-inspect/vitest` and `@agent-inspect/jest` reporter packages, the shared experimental `agent-inspect/reporters` helpers, and the `agent-inspect ci-summary` workflow for deterministic local reporter manifests and CI artifacts.

### Patch Changes

- Updated dependencies [efb3fef]
  - agent-inspect@2.2.0

## 2.1.0

### Minor Changes

- 1e5e889: Release v2.1.0 with deterministic local eval and redaction utilities.

  Adds the public optional `@agent-inspect/redact` and `@agent-inspect/eval` packages, root CLI redaction and eval workflows, shared redaction profiles/findings, deterministic local eval checks, and adoption recipes for local eval, share-safe traces, and CI artifacts.

### Patch Changes

- Updated dependencies [1e5e889]
  - agent-inspect@2.1.0

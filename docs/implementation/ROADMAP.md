# AgentInspect Canonical Roadmap (permanent)

**Baseline:** `agent-inspect@7.0.3` (published)
**Roadmap horizon:** **7.0.3** published; behavioral-testing sequence authorized; F1–F5 recipe-verifier holds closed; **M1b landed (#640)**; **behavioral-testing sequence complete**; **7.0.x stabilization**
**Status:** **7.0.3 published**; evalRun check-entry validation published; partner issues #484/#437/#450 remain open; Jan Windows measurement is **historical** (completed; #209 untested cells remain); leave #496/#506 red while CI fails; **7.0.x stabilization**
**Primary objective:** Local behavioral testing and debugging—share-safe artifacts, trustworthy declared checks, and per-action evidence—without schema 1.1, hosted SaaS, or fabricated external evidence
**Persisted trace schema:** remains `1.0`
**Package policy:** no new public packages without a separate decision
**Network policy:** no new default network behavior
**Product boundary:** local-first and customer-owned; no maintainer-hosted SaaS
**Named train:** `behavioral-testing-v7-sequence`
**Active plan:** [active/NEXT-RELEASES.md](./active/NEXT-RELEASES.md)
**Sequence decision:** [active/V7-SEQUENCE-DECISION.md](./active/V7-SEQUENCE-DECISION.md)
**Deferred limits:** [KNOWN-ISSUES — F5](../KNOWN-ISSUES.md#deferred-p2-recipe-verifier-limitations)

---

## Current maintenance posture

> **Correctness, security, compatibility, interoperability, and public-truth work remain active. Implementation of the local behavioral-testing sequence is authorized. External conformance claims stay gated.**

---

## 1. Executive decision

The `6.16.0`–`6.17.7` line delivered repository health, Evidence UX, public proof, redaction/verify-safe parity, and DX truth. Remaining concentration: release hygiene, destructive CLI correctness, MCP untrusted-trace boundary, differentiation proof, adapter capture parity, redaction workflow, and future contract semantics.

The canonical release sequence is:

```text
6.17.5  Release integrity, capability truth, and adversarial check-engine integrity  (published)
6.17.6  Security containment + dependency remediation  (published)
6.17.7  High-confidence redaction/verify-safe parity + DX truth + Evidence recipe  (published)
6.17.8  Closeout + trust-boundary: #340 clean --keep; MCP untrusted-trace; tracker truth  (published)
6.17.9  Conditional: verified security or compatibility corrections only

6.18.0  Safe adoption and differentiation (same-output/wrong-path; no-key adapters; preview; redact UX)  (published)
6.18.1  Reserved 6.18 corrections only

6.19.0  External evidence + derived failure semantics (TraceReader authoring; failure roles; interop)  (published)
6.19.1  Reserved 6.19 corrections only

6.20.0  Alternative valid paths and causal / strict ordering modes  (published)
6.20.1  Reserved contract compatibility patch only

6.21.0  Actor-scoped contracts and outcome provenance requirements  (published)
6.21.1  Reserved multi-agent contract patch only

6.22.0  Cross-runtime causal fidelity (mapping ledger, relationship facts, W3C MCP demo)  (published)
6.22.1  Reader/correlation corrections only

6.23.0  Structured control contracts (bounded tool-input checks)  (published)
6.23.1  Contract/privacy corrections only

6.24.0  Production adoption and distribution (external retained-use gate)  (published)
6.24.1  Adoption corrections only

6.25.0  Stability baseline  (published)
6.25.1  Critical correctness (retry / omitted-payload)  (next)
6.25.2  Reserved corrective patch only

6.26.0  Outcome-aware behavioral sessions (#362)
6.26.1  Behavioral-session corrections only

6.27.0  Bounded safe recovery contracts
6.27.1  Recovery-contract corrections only

6.28.0  Reviewer-reproducible Evidence
6.28.1  Evidence-binding corrections only

6.29.0  Provider usage fidelity and adapter compatibility  (published)
6.29.1  Post-6.29 hardening (redaction, OTLP honesty, recovery, AI SDK, Evidence, DX)  (published)
6.29.2  Published runtime/CLI integrity + adapter/Evidence fidelity  (published)
6.29.3  Corrective: MCP Proxy wrap + persisted usage fidelity  (published)
6.29.4  MCP and package trust integrity (annotations, LICENSE, demo sync, comparability/retry guidance)  (published)
6.29.5  Trustworthy existing checks (confidence; uncertain-write fail-closed; circuit count/kind/scope; accounting)
6.29.6  Safe sharing + CI/outcome guidance + Jest association; capture investigate-only until library repro

6.30.0  Strict CLI access to existing rich TraceContract engine  (amends prior comparable-Evidence allocation)
6.30.1  Rich-CLI contract corrections only

6.31.0  Scoped typed cross-kind ordering  (amends prior failure-first review-UX allocation)  (published)
6.31.1–6.31.5  Status/publish/parentage, integrations, OTLP BigInt timestamps, URL/FS, URI userinfo  (published)
6.31.6  false-SAFE marker-slash + multihost MongoDB residuals  (published)
6.31.7  Timeline identity (#454) + P03 false-pass checks; P06 AI SDK docs  (published)
6.31.8  P07 export fidelity + P20 OTLP + integration honesty  (published)
6.31.9  Suite assertion integrity + packed CJS context identity  (published)
6.31.10 API misuse diagnostics  (published)
6.31.11 Suite/capture trust follow-through (explain, rules, expect, OpenAI recipe, safety, provenance, smoke)  (published)

6.31.12 Promptfoo verifiers, strict suite config, OpenAI SDK boundary  (published; Promptfoo assertion identity reopened)
6.31.13 Run duration, logical execution-step counts, OTLP recursive validation  (published)
6.31.14 Collector/Elastic structured identity verifiers  (published; selected fields / live path reopened; actual Elastic = C10)
6.31.15 Executable/packed matrix + docs consolidation  (published; CI wiring / kit provenance reopened)
6.31.16 C01 + C07–C09 + C11 verifier acceptance reopen  (published)
6.31.17 W26 sensitive-key complete-marker + merged Windows --policy (#473)  (published)
6.31.18 Fix-Owes recovery / OTLP identity / recipes / MCP SDK packed e2e  (published)
6.31.19 Residual Fix-Owes recovery + OTLP identity fixtures  (published)
6.31.20 Oct 11 MCP RequestOptions forward + Headsign/Keniel/evidence fixture owes  (published)
6.31.21 MCP options+metadata compose; SDK Client TS; Roy O05 redelivery  (published)
6.31.22 Prompt A identity fidelity (#484 matrix)  (published)
6.31.23 Prompt A residuals — compare-before-bound + delivery_event_base  (published)
6.31.24 MCP runId and legacy slowest-path descriptions  (published)
6.31.25 Strict stack/errorStack/stackTrace redaction  (published)
6.31.26 MCP isError tool-result outcome  (published)
6.31.27 Timeout-ledger saved-trace verifier  (published)
6.31.28 Starter tool-before-answer orderRelations  (published)
6.31.29 Recipe evidence integrity (#492 probes, #486 one-pass, Nest opaque refs)  (published)
6.31.30 Nest/HTML/Om + Oct 29 evidence packets  (published)
6.31.31 Oct 30 residuals (R1–R6 / N1–N2)  (published)
6.31.32 Overnight causal ties / Stripe / evidence assessment / starter (#517–#520, #523)  (published)
6.31.33 Unfinished before-order + lookalike tool findings (#521, #522)  (published)
6.31.34–6.31.40 Historical patches (token-budget, adapters, Trusted Publish hardening)  (published)
6.31.41 N1 malformed token-budget fail-closed  (published)
6.31.42 N2 eval/check logical LLM budgets  (published)
6.31.43 N3 unfinished-after order + refund identity joins  (published)
6.31.44 N4 Gary/Uduak/Roy/Om saved-evidence repairs  (published)
6.31.45 N5 Kyle timeout correlated read-back  (published)
6.31.46 N6 Frank acceptance design + N7 docs/diagnostics  (published)
6.31.x Conditional public defect only (omit empty slots)

recipes   Collector roundtrip; executable Promptfoo; Elastic indexed readback (no root vendor deps)

website  Headers/crawler (#458) done; links/quickstart/TOC/badges retained

6.32.0  Opt-in strict contract validation — published
6.32.1  Offline decision report HTML — published
6.33.0  AI SDK and test-runner qualification — published
6.34.0  Opt-in per-action prerequisite matching — published

7.0.0   Strict declared-check defaults after migration, parity, and release qualification — published
7.0.1   7.0.x stabilization (contract flags, adapters, CLI outcomes, retrieval, tracing, SkillCI recipe) — published
7.0.2   Key-based local redaction guidance and Python OTLP recipe — published
7.0.3   Reject malformed evalRun check entries before evaluation — published
```

**Amendment (2026-09-18):** Prior `6.30.0` comparable-Evidence / interop and `6.31.0` failure-first review-UX allocations are superseded by the sequence above. Do **not** mark `EVIDENCE GATE APPROVED` from private case-study summaries alone.

**Amendment (2026-09-19):** Post-6.31.0 train was **website-first** (`website-correctness-post-6310`). Do **not** invent or consume **6.32.0** for website/routine patches.

**Amendment (2026-09-22):** After **6.31.6**, named train was `correctness-after-6316`. Website headers (#458) and OTLP BigInt timestamps are done. **6.31.7–6.31.11** subsequently shipped (see sequence).

**Amendment (2026-09-28):** After **6.31.11**, named train is `stability-after-63111`. Slots **6.31.12–6.31.15** published. Closure audit same day **reopens C01, C07–C09, C11** for **6.31.16+**. Stability package chunk IDs (C00–C12) are a new numbering; prior suite-trust C01–C13 are historical closures.

**Amendment (2026-10-07):** **6.31.16** published. Stale “6.31.17 = C07–C08…” slot labels retired (that work shipped in 6.31.16). Next public patch is **6.31.17** = W26 complete-marker hardening + already-merged Windows `#473`. Residual Promptfoo/OTLP/kit controls are W01 (repo-first). **6.32.0** remains blocked.

**Amendment (2026-10-07 later):** **6.31.17** published (all 18). W01 (#481–#483), W02 (proactive-ai-demo #6–#8), W03 matrix honesty, and W26 are done. W11 bounded-read-recovery replay remains green — no empty **6.31.18**. Next repo work is W04+ artifact packages; **EVIDENCE_GATE** still not approved.

**Amendment (2026-10-11):** **6.31.18**–**6.31.20** published (all 18). Fix-Owes and Oct 11 MCP RequestOptions / fixture owes shipped. W23A (#490) aligns this roadmap and active-plan pointers to **6.31.20**. **EVIDENCE_GATE** still not approved; keep #209 open.

**Amendment (2026-10-29):** Pointers reconciled to published **6.31.27** (Trusted Publish 40222772749). Historical **6.31.21**–**6.31.27** slots recorded as published. **6.31.28** starter order relation is on main (`e65e9445`); Version Packages [#512](https://github.com/rajudandigam/agent-inspect/pull/512) remains open (CI/Dependency Review may need `gh run rerun` when stuck at `action_required`). Do **not** merge [#505](https://github.com/rajudandigam/agent-inspect/pull/505) as-is (stops at 6.31.23 / “next = D1 isError”). Draft [#513](https://github.com/rajudandigam/agent-inspect/pull/513) evidence handoff stays separate. Next implementation after publish: #486 comparable cohort. **EVIDENCE_GATE** still not approved; **V7_DECISION: NO-GO**.

A 7.0 major is justified only if declared-check defaults change previously accepted malformed or insufficiently evidenced policies. No new trace schema. No TrueForge-specific package. No full-content capture mode. No general temporal/workflow DSL.

The product identity remains:

> **AgentInspect is the local evidence debugger and trajectory-test toolkit for TypeScript agents: see what the agent did, fail CI when it follows the wrong path, and keep a share-checked artifact—without an account, collector, or default upload.**

---

## 2. Active train — v6.17.5 release integrity + check integrity

**Goal:** Restore repository green status, make adapter limitations impossible to misunderstand, and eliminate fail-open behavior in the deterministic check layer.

### 2.1 Public-truth atomicity

- Root `package.json` version is authoritative for mechanical surfaces.
- `pnpm public-truth:sync` updates README / ROADMAP / docs README / PUBLIC-PRODUCT-FACTS / website product metadata / AI assets / demo provenance version fields.
- Claim ledger uses a **claim-content digest** so patch bumps do not require fabricated human attestation when claim text is unchanged.
- Changesets Version Packages runs sync before public-truth validation.

### 2.2 Demo verification fail-closed

`demo:verify` must fail with `AI_DEMO_VERIFY_CLI_MISSING` when the CLI artifact required for Evidence verification is absent. No silent skip.

### 2.3 Tail truncation recovery

When a watched file shrinks below the saved offset, reset offset, clear partial-line buffer, keep the session active. Do not claim full inode-aware rotation unless implemented.

### 2.4 Visible preview capability truth

AI SDK and OpenAI Agents accept `capture: "preview"` but persist metadata-only. Emit one visible `AI_ADAPTER_PREVIEW_NOT_AVAILABLE` warning per instance. **Do not** implement preview capture in 6.17.5.

### 2.5 TraceContract ordering documentation

`tools.requiredOrder` expands to adjacent pair checks comparing **first occurrences** (start/encounter order). Document; do not change the algorithm. GitHub #308 first-occurrence docs/tests land here; strict `requiredOrderMode` implementation is deferred to 6.20.0.

### 2.6 Stale wording cleanup

Replace obsolete “evolves during v1.x” current-API wording with support-level language. Do not rewrite historical changelogs.

### 2.7 Issue reconciliation (chunk 6.17.5-8)

Map GitHub issues #308–#311 to release trains. #310 closed after visible-warning acceptance.

### 2.8 Adversarial check-engine integrity (chunks 6.17.5-9 … 6.17.5-17)

Fail-closed deterministic gate hardening:

| Area | Deliverable |
| --- | --- |
| Strict config | Unknown keys / invalid values / effectless `--config` reject |
| Rule evidence | `ruleExecutions` + `summary.rulesEvaluated`; zero rules → error |
| Ordering | Unique contract order IDs; TraceContract `requiredOrder` implies presence; overlap warning |
| Tool policy | Forbidden/required/allowed/counts observe running invocations |
| Observations | CLI `--fail-on-observation` requires at least one outcome |
| Durability docs | Diagnostic evidence ≠ event-sourced / WAL runtime |

**Do not** implement in 6.17.5: preview capture, `alternatives.anyOf`, `requiredOrderMode`, actor scope, handoff digests, outcome provenance enforcement.

---

## 2A. Issue traceability (GitHub → release)

```text
#310 → 6.17.5 (closed — visible warning)
#308 → 6.17.5 docs/tests + 6.20.0 requiredOrderMode (roadmap-now; stay open until modes ship)
#311 → 6.18.0 (adapter preview — shipped with 6.18.0)
#309 → 6.20.0 alternatives.anyOf (roadmap-now; stay open)
#315 → 6.20.0 PR for causal requiredOrder modes (keep open)
#320 → 6.21.0 actor-scoped TraceContracts (roadmap-next; stay open)
#321 → 6.21.0 outcome provenance (roadmap-next; stay open)
#331 → conditional 6.22.0 (design confirmed; existing APIs only; not implemented; roadmap-future)
```

---

## 3. Later trains (planned / conditional)

| Release | Theme | GitHub | Notes |
| --- | --- | --- | --- |
| **6.17.7** | Redaction/verify-safe parity + DX truth + Evidence recipe | #327/#333; #316/#335 | Published |
| **6.17.8** | Closeout + trust-boundary | #340; MCP untrusted-trace; #297 if green | Published |
| **6.17.9** | Conditional corrective patch | — | Only verified security/compat defects |
| **6.18.0** | Safe adoption and differentiation | #311, #213, #307, #328, #329, #330 | Published |
| **6.19.0** | External evidence + derived failure semantics | #354/#355 | Published |
| **6.20.0** | `alternatives.anyOf` + ordering modes | #309, #308/#315 | Published |
| **6.21.0** | Actor-scoped contracts + outcome provenance | #320, #321 | Published |
| **6.22.0** | Cross-runtime causal fidelity | relationship facts, mapping ledger, W3C MCP demo; #331 recipe folded | Published |
| **6.23.0** | Structured control contracts | bounded tool-input checks | Published |
| **6.24.0** | Production adoption / distribution | #295 VS Code decision; external retained-use gate | Published |
| **6.25.0** | Stability baseline | maintenance cut; #386/#387 | Published |
| **6.25.1** | Critical correctness | retry identity + omitted-payload preflight | Published |
| **6.26.0** | Outcome-aware behavioral sessions | #362 dual-axis summaries | Published |
| **6.27.0** | Bounded safe recovery | read-recovery oracle first | Published |
| **6.28.0** | Reviewer-reproducible Evidence | resolved contract binding | Published |
| **6.29.0**–**6.29.6** | Usage fidelity through safe sharing | published line | Published |
| **6.30.0** | Rich CLI TraceContracts | amends prior comparable-Evidence plan | Published |
| **6.31.0**–**6.31.15** | Typed ordering through matrix/docs consolidation | published line | Published (partial acceptance; C01/C07–C09/C11 reopened) |
| **6.31.16** | Verifier acceptance reopen | published | Done |
| **6.31.17** | W26 marker + Windows `#473` | published | Done |
| **6.31.18** | Fix-Owes recovery / OTLP / recipes / MCP packed e2e | published | Done |
| **6.31.19** | Residual Fix-Owes fixtures | published | Done |
| **6.31.20** | Oct 11 MCP RequestOptions + fixture owes | published | Done |
| **6.31.21** | MCP options+metadata; SDK Client TS; O05 redelivery | published | Done |
| **6.31.22** | Prompt A identity fidelity (#484) | published | Done |
| **6.31.23** | Prompt A residuals (compare-before-bound; delivery_event_base) | published | Done |
| **6.31.24** | MCP runId / legacy slowest-path descriptions | published | Done |
| **6.31.25** | Strict nested stack redaction | published | Done |
| **6.31.26** | MCP isError tool-result outcome | published | Done |
| **6.31.27** | Timeout-ledger saved-trace verifier | published | Done |
| **6.31.28** | Starter tool-before-answer orderRelations | published | Done |
| **6.31.29** | Recipe evidence integrity (#492/#486/Nest privacy) | published | Done |
| **6.31.30** | Nest/HTML/Om + Oct 29 evidence packets | published | Done |
| **6.31.31** | Oct 30 residuals (R1–R6 / N1–N2) | published | Done |
| **6.31.32** | Overnight #517–#520, #523 | published | Done |
| **6.31.33** | #521 unfinished before-order + #522 lookalike findings | published | Done |
| **6.31.41** | N1 malformed token-budget fail-closed | published | Done |
| **6.31.42** | N2 eval/check logical LLM budgets | published | Done |
| **6.31.43** | N3 unfinished-after order + refund identity | published | Done |
| **6.31.44** | N4 Gary/Uduak/Roy/Om saved-evidence | published | Done |
| **6.31.45** | N5 Kyle timeout correlated read-back | published | Done |
| **6.31.46** | N6 Frank design + N7 docs/diagnostics | published | Leave #496/#506 red while CI fails; F1–F5 deferred |
| **6.31.x** | Conditional public defect only | omit if empty | Skip unless defect reproduces |
| **6.32.0** | External conformance + compact review | conditional | **BLOCKED_ON_EXTERNAL_EVIDENCE** |
| **6.33.0** | Additive usability when justified | recipes / APIs | Conditional minor |

### 3.1 v6.18.0 — adapter capture parity (#311)

**Goal:** Make `capture: "preview"` persist bounded, redacted preview fields across AI SDK, OpenAI Agents, and LangChain adapters with shared diagnostics.

**Acceptance (17 bullets):**

1. Shared capture contract documented (metadata-only default; preview opt-in).
2. `capture: "preview"` persists bounded preview fields when source data is available.
3. `capture: "metadata-only"` remains default; no behavior regression.
4. Diagnostics history retained (`lifecycleWarnings`, `lastWarning`).
5. Optional `onDiagnostic` callback for adapter consumers.
6. Bounded preview helper shared across adapters (max chars, field selection).
7. AI SDK adapter parity with shared contract.
8. OpenAI Agents adapter parity with shared contract.
9. LangChain adapter parity with shared contract.
10. Functional `redactionProfile` honored when preview is enabled.
11. Functional `maxPreviewChars` honored when preview is enabled.
12. `AI_CAPTURE_FIELD_UNAVAILABLE` diagnostic when a requested preview field cannot be sourced.
13. Writer flush rules unchanged; preview fields respect serialized-size limits.
14. Conformance tests across all three adapters.
15. No raw full-content persistence by default.
16. No root API leak; capabilities remain on adapter subpaths.
17. Remove or downgrade `AI_ADAPTER_PREVIEW_NOT_AVAILABLE` when preview is actually implemented.

### 3.2 v6.19.0 — external persisted-event readers

**Goal:** Authoring guidance and TrueForge receipt recipe for arbitrary persisted agent-event sources through the existing reader architecture.

Pipeline:

```text
foreign source JSON
→ TraceReader
→ PersistedInspectEvent / TraceReadResult
→ optional TraceTransform
```

A TraceTransform is **not** the decoder for raw vendor JSON. No official TrueForge package.

### 3.3 v6.20.0 — alternative valid paths (#309 + #308)

**Goal:** Deterministic contract composition for legitimate alternate agent paths without weakening local-first safety.

**Planned APIs (document only until implementation):**

#### `alternatives.anyOf` (#309)

- Shape: one level of alternative path groups; each group is a deterministic valid path.
- Evaluation: contract passes when **one** alternative group fully satisfies its rules.
- Constraints: no nested `anyOf`, no predicates, no runtime branching DSL.
- **Status (6.20):** implemented on `feat/620-flexible-contracts`.

#### `requiredOrderMode` (#308)

| Mode | Semantics |
| --- | --- |
| `"first-occurrence"` (default) | Legacy first-start / encounter ordering among present tools |
| `"happens-before"` | First matching before-event must **end** before first matching after-event **starts** |
| `"all-occurrences"` | Every before-event must end before every after-event starts |

**Contributor note:** @HsienW PR #315 commits are preserved with authorship on the 6.20 feature branch.

### 3.4 v6.21.0 — actor-scoped contracts and outcome provenance

**Goal:** Multi-agent session contracts that select a specific actor, plus trustworthy observation requirements.

- Scope selectors based on explicit metadata: `runId`, `subAgentId`, `groupId`, `workflowStep`, or explicit subtree/root event where supported
- Zero selector matches → error; ambiguous single-actor selector → error
- No timestamp-only actor inference
- Outcome provenance: require `method` and/or `evidence`; optionally require referenced event ID in same run/session

Declared-versus-enforced control evidence conventions shipped in 6.23.0.

### 3.5 v6.22.0 — cross-runtime causal fidelity

Preserve meaning when AgentInspect reads executions it did not produce:

- Version-pinned OpenInference / OTLP mapping ledgers with known-loss rows
- Read-time typed relationship facts (no parent-hierarchy rewrite; no timestamp inference)
- Explicit operation/attempt identity metadata (`operationId`, `attemptId`, `fallbackOf`, …)
- Optional omitted-payload digest commitments (digest ≠ redaction)
- No-key W3C MCP propagation recipe with negative control
- Guardrail refusal / non-action recipe (#331) using existing TraceContract APIs only

### 3.6 v6.23.0 — structured control contracts

Bounded tool-input checks (JSON Pointer + limited operators), mixed per-rule ordering, declared-versus-enforced controls, retry/side-effect safety using explicit attempt identity.

### 3.7 v6.24.0 — production adoption

Framework-first setup, distribution polish, VS Code publish-or-close (#295). Publication of an “adoption” claim requires maintainer-supplied retained-use evidence (`BLOCKED_ON_EXTERNAL_EVIDENCE` otherwise).

### 3.8 v6.25.0 — stability baseline

Freeze support expectations, documentation truth, and maintenance posture before any conditional v7 assessment.

Historical `6.16.x`–`6.17.1` repository-health and Evidence UX work remains summarized in [history/ROADMAP-HISTORY.md](../history/ROADMAP-HISTORY.md) and Git tags.

---

## 4. Non-negotiable boundaries

- Persisted schema remains `1.0`; v0.1 and v0.2 traces remain readable
- No new public package; no root/core framework dependency leak
- No account, collector, hosted service, default upload, or hidden telemetry
- Metadata-only remains the default adapter capture mode
- Instrumentation failures never replace application failures
- Evidence v2 integrity semantics remain compatible
- AgentInspect traces are diagnostic evidence, not an event-sourced application runtime

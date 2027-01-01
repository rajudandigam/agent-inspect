# Current task

```yaml
executionMode: maintainer-reviewed
namedTrain: behavioral-testing-v7-sequence
currentTrain: behavioral-testing-v7-sequence
trainStatus: "Published 7.0.3; evalRun check-entry validation published; Task D review-only"
currentChunk: "7.0.x stabilization"
nextAction: "Maintain 7.0.x with proven regression fixes; leave PR 601 and PR 602 unmerged; keep partner #484/#437/#450 and #209 visible; leave #496/#506 red."
canonicalRoadmap: docs/implementation/ROADMAP.md
activePlan: docs/implementation/active/NEXT-RELEASES.md
sequenceDecision: docs/implementation/active/V7-SEQUENCE-DECISION.md
deferredLimitations: docs/KNOWN-ISSUES.md#deferred-p2-recipe-verifier-limitations
pendingManualGate: "EVIDENCE_GATE not approved — external conformance claims only; 7.0 publication requires the V7 checklist; partner #484/#437; Frank PROPOSED-527 API decisions before a public acceptance surface"
worktreeIgnoreOnly:
  - .redstamp/
  - redstamp-proposal-issue-body.md
  - .tmp-plumbline/
  - tmp/
  - .worktrees/
  - .webmcp-integration-work/
  - release-artifacts/
```

## Note

Published **7.0.3** rejects malformed `evalRun` check entries before reading a trace or running any rule. **7.0.2** remains the key-based local redaction README guidance and the offline Python OTLP recipe. **7.0.1** remains the 7.0.x stabilization patch. **7.0.0** remains the strict declared-check default with the [migration guide](../TRACE-CONTRACTS.md#migrating-from-6x-to-70). See [KNOWN-ISSUES](../KNOWN-ISSUES.md#deferred-p2-recipe-verifier-limitations). Issues, PRs, and collaboration remain open as usual. Do not treat recipe PASS as external-effect, authorization, or native-browser proof.

Tenet UI MCP case study at `/docs/case-studies/tenet-ui-mcp/` is ready to land on `main`. Docs index, MCP integrations, website nav/search/sitemap, and Markdown sync were verified locally. This is a website/docs change: deploy the site after merge. Do not cut an npm patch or Changeset for it.

## Completed

| Chunk | Release | Notes |
| --- | --- | --- |
| N1 | **6.31.41** | malformed budget fail-closed |
| N2 | **6.31.42** | eval/check logical LLM budgets |
| N3 | **6.31.43** | unfinished-after order; refund identity joins |
| N4 | **6.31.44** | Gary/Uduak/Roy/Om saved-evidence repairs |
| N5 | **6.31.45** | Kyle timeout correlated read-back |
| N6 | **design** | PROPOSED-527 repeated-run acceptance (no public API yet) |
| N7 | **6.31.46** | finding preview bounds + starter/roadmap docs |
| P1 | **6.31.47** | suite/gate run-scoped evidence + threshold dir/`ok:false` |
| Community | **6.31.48** | #573–#575 CLI fixes; #578 MCP docs/test; #579 #437 fixtures |
| Apurv MCP V2 | **6.31.49** | callToolSignature params-options + McpTracedClient typing + packed dual-SDK e2e (#583 → #584 → Publish) |
| Evidence HTML | **6.31.50** | evidence CI HTML outcomes (#587 → #588 → Publish 49172030297); post-release #589/#590/#592/#500/#532/#563 |
| Stability A–C + E | **6.31.51** | repeated gate flags (`473dd521`), per-run gate thresholds (`77e24224`), truthful view `unknown` status (`3ce8702a`), #592 LangChain 1.x (`889cd617`); #593 → Publish `50390234901` (18/18 npm) |
| OTLP cache tokens | **6.31.52** | preserve explicit `cached` / `cacheWrite` in OTLP JSON on `local`/`share` (omitted under `strict`), update SemConv inventory + docs; #594 → #595 → #596 → Publish `50402754414` (18/18 npm; MLflow 3.18.1 + post-publish npm verified) |
| Share/strict markers | **6.31.53** | replace checksum-valid IBANs and private home paths on share/strict derived copies; #604 → #605 → Publish `51519451979` (18/18 npm) |
| HTML sidecar identity | **6.31.54** | record custom HTML basenames in Evidence sidecars; #606 → #607 → Publish `51530069827` (18/18 npm) |
| 0B public docs | docs | reconciled public roadmap and contributor guides to 6.31.54; PR #608; PR 601 left unmerged |
| P2 executable examples | **6.31.55** | package README examples match published APIs; #609 → #610 → Publish `51628614380` (18/18 npm) |
| P3 retry identity | **6.31.56** | nested attempt identity for relationship facts; #611 → #612 → Publish `51637087483` (18/18 npm); PR 602 left unmerged |
| P4 model/usage | **6.31.57** | requested/configured/served identity and streamed cache/reasoning counts; #613 → #614 → Publish `51647094823` (18/18 npm) |
| P5a F1 timeout-ledger | **6.31.58** | same-run request identity and post-action read-back required for `pass`/`landed`; #615 → #616 → Publish `51652907816` (18/18 npm) |
| P5b F2 refund-value | **6.31.59** | lookup-after-refund, running above-threshold, reused grants, and operation identity conflicts fail; #617 → #618 → Publish `52023634049` (18/18 npm) |
| P5c F4 nestjs tenant-commitment | **6.31.60** | parseable tenant commitments required; empty/malformed/redacted/inconsistent bodies cannot pass; #620 → #621 → Publish `52048127750` (18/18 npm) |
| P6a F3 comparable-cohort | **6.31.61** | null/unrecognized rows, packet-escaping symlinks, missing members, and ambiguous identity fail; #622 → #623 → Publish `52056394919` (18/18 npm) |
| P6b F5 browser-mcp | **6.31.62** | wrong run/attempt, negative/incomparable wait times, and summary-only records fail; #624 → #625 → Publish `52062454134` (18/18 npm) |
| M1a shared contract validation | main | core `validateTraceContractDeclaration`; CLI `--config` reuses the same parser; #626 |
| M1b strict opt-in | main | `{ strict: true }` on JS/CLI/matchers; 6.x JS defaults unchanged; #627 |
| M1c decision object | main | versioned TraceContract decision and strict/legacy comparison; #628 |
| Eval decision parity | main | `evalTraceContract` shares the decision object; #636 |
| 6.32.0 opt-in strict validation | **6.32.0** | `{ strict: true }`, versioned decision, CLI JSON `decision`; #637 → #638 → Publish `52162598188` (18/18 npm) |
| M1b starter and offline report | main | Two-question starter, MCP argument cases, readable offline decision report; #640 |
| 6.32.1 offline decision report | **6.32.1** | Skip links, failed-call event IDs, stale-binding banner; #641 → #642 → Publish `52180887325` (18/18 npm) |
| M2 AI SDK and Vitest compatibility | **6.33.0** | AI SDK 6/7 and Vitest 2–5 packed matrices; #644 → #645 → Publish `52195152126` (18/18 npm) |
| M3 per-action prerequisite matching | **6.34.0** | Opt-in `steps.prerequisite` and 16-case corpus; #647 → #648 → Publish `52214837849` (18/18 npm) |
| V7 strict defaults and migration | **7.0.0** | Strict declared-check defaults, migration, and rollback; #650 → #651 → #652 → Publish `52229843944` (18/18 npm) |
| 7.0.x stabilization | main | Contract flags, eval options, adapter status/usage, CLI outcomes, retrieval observations, quiet disabled tracing, starter tool, adapter characterization, SkillCI recipe; #656–#666 |
| 7.0.1 stabilization patch | **7.0.1** | #667 → #668 → Publish `52476396412` (18/18 npm) |
| 7.0.x remaining docs and recipe | main | Key-based local redaction README guidance and offline Python OTLP recipe; #670–#671 |
| 7.0.2 remaining docs/recipe patch | **7.0.2** | #672 → #673 → Publish `52585934750` (18/18 npm) |
| 7.0.3 evalRun check-entry validation | **7.0.3** | #678 → Publish `53071516024` (18/18 npm) |

## Residual queue

| Item | Status |
| --- | --- |
| Task D — LangChain model identity precedence | review-only — awaiting `@rodrigogaraujo` follow-up PR and maintainer policy (`provider` vs `requested`); `precedence.mjs` 2/3 (`both` diverges between `stream: false` and `stream: true`) |
| F5 browser-mcp verifier | closed in 6.31.62 — paired probes published |
| #496 / #506 | leave red while checks fail (grouped majors) |
| #513 | draft parked (historical evidence URLs) |
| #571 | 0B landed contributor-guide reconcile; leave the issue open pending maintainer close |
| Partner #484 / #437 / #450 | open (#437 C/D/E fixtures landed; field decisions remain) |
| 6.32 / v7 | **7.0.3 published**; behavioral-testing sequence complete — [V7-SEQUENCE-DECISION.md](./active/V7-SEQUENCE-DECISION.md); EVIDENCE_GATE remains unapproved for external claims |

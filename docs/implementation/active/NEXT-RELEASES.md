# Active execution plan — after 6.31.33

**Authority:** [../ROADMAP.md](../ROADMAP.md)
**Baseline:** **published** `agent-inspect@7.0.3` (all 18)
**Named train:** `behavioral-testing-v7-sequence`
**Program status:** Published **7.0.3**. Implementation of the local behavioral-testing sequence is authorized by [V7-SEQUENCE-DECISION.md](./V7-SEQUENCE-DECISION.md). **EVIDENCE_GATE not approved** for external conformance claims. F1–F5 recipe-verifier holds are closed ([KNOWN-ISSUES](../../KNOWN-ISSUES.md#deferred-p2-recipe-verifier-limitations)). 7.0.x stabilization published in 7.0.1. README redaction guidance and the Python OTLP recipe published in 7.0.2. Malformed `evalRun` check entries are rejected in 7.0.3.

## Sequence

1. **6.31.12**–**6.31.20** — **published** (historical)
2. **6.31.21**–**6.31.23** — MCP compose / Prompt A identity + residuals — **published**
3. **6.31.24**–**6.31.26** — MCP descriptions; strict stack redaction; MCP isError outcome — **published**
4. **6.31.27** — timeout-ledger saved-trace verifier — **published**
5. **6.31.28** — starter `steps.orderRelations` tool-before-answer — **published**
6. **6.31.29** — recipe evidence integrity (#492 saved probes, #486 one-pass verifier, Nest opaque refs) — **published**
7. **6.31.30** — Nest consumption; HTML lifecycle join; Om wait diagnostics (+ evidence/docs for 06–12) — **published**
8. **6.31.31** — Oct 30 residuals (R1–R6, N1 packed-SDK assertions, N2 Roy UNPROVABLE) — **published**
9. **6.31.32** — overnight #517/#518/#519/#520/#523 — **published**
10. **6.31.33** — #521 unfinished before-order + #522 lookalike tool findings — **published**
11. **6.31.41**–**6.31.46** — N1–N7 residuals — **published**
12. **6.31.47** — P1 CI evidence-binding (run-scoped suite/gate; threshold dir precedence; read-error `ok: false`) — **published**
13. **6.31.48** — community triage (#573–#575 CLI report/search/stats; #578 MCP structured args docs/test; #579 #437 key-join fixtures) — **published**
14. **6.31.49** — Apurv MCP V2 (`callToolSignature` params-options + `McpTracedClient` typing + packed dual-SDK e2e; #583 → #584) — **published**
15. **6.31.50** — evidence CI HTML outcomes (#587 → #588; Publish `49172030297`) — **published**
16. **6.31.51** — stability patch (repeated gate flags, per-run gate threshold aggregation, truthful `view` `unknown` status for abandoned runs, #592 LangChain 1.x usage/model name; #593 → Publish `50390234901`, 18/18 npm) — **published**
17. **6.31.52** — OTLP JSON cache token counts (`gen_ai.usage.cache_read.input_tokens`, `gen_ai.usage.cache_write.input_tokens` on `local`/`share`, omitted under `strict`; SemConv inventory + docs; #594 → #595 → #596 → Publish `50402754414`, 18/18 npm; MLflow 3.18.1 verified) — **published**
18. **6.31.53** — Share/strict JSONL marker repair (checksum-valid IBANs and private home paths on derived copies; #604 → #605 → Publish `51519451979`, 18/18 npm) — **published**
19. **6.31.54** — Custom HTML sidecar identity (`--format html --out review.html` records that basename; #606 → #607 → Publish `51530069827`, 18/18 npm) — **published**
20. **0B** — public docs reconcile to 6.31.54 — **landed** (PR #608); PR 601 left unmerged; Vercel preview on 601 remains authorization-required
21. **6.31.55** — P2 executable installed-package examples (#609 → #610 → Publish `51628614380`, 18/18 npm) — **published**
22. **6.31.56** — P3 nested attempt identity (#611 → #612 → Publish `51637087483`, 18/18 npm) — **published**; PR 602 left unmerged
23. **6.31.57** — P4 model and usage fidelity (#613 → #614 → Publish `51647094823`, 18/18 npm) — **published**; Task D remains review-only
24. **6.31.58** — P5a F1 timeout-ledger verifier (#615 → #616 → Publish `51652907816`, 18/18 npm) — **published**
25. **6.31.59** — P5b F2 refund-value verifier (#617 → #618 → Publish `52023634049`, 18/18 npm) — **published**
26. **6.31.60** — P5c F4 nestjs tenant-commitment verifier (#620 → #621 → Publish `52048127750`, 18/18 npm) — **published**
27. **6.31.61** — P6a F3 comparable-cohort verifier (#622 → #623 → Publish `52056394919`, 18/18 npm) — **published**
28. **6.31.62** — P6b F5 browser-mcp-observed-outcomes verifier (#624 → #625 → Publish `52062454134`, 18/18 npm) — **published**
29. **M1a** — extract pure TraceContract declaration validation — **landed** (#626)
30. **M1b** — opt-in `{ strict: true }` validation — **landed** (#627)
31. **M1c** — versioned decision object and strict/legacy comparison — **landed** (#628)
32. **Residual** — Task D LangChain model identity precedence (review-only, awaiting `@rodrigogaraujo` follow-up PR and policy choice); #484 partner acceptance of path-scrubbed -003; #437 field decisions (C/D/E fixtures landed); #571 docs landed, leave open pending maintainer close; Indu v3 **blocked**; leave #496/#506 failing while CI fails; park draft #513. Jan Windows measurement is **historical** (completed; not PENDING). #209 untested cells remain open.
33. **W22** — C10 Elastic / Collector Docker — credential/environment gated
34. **6.32.0** — opt-in strict contract validation (#637 → #638 → Publish `52162598188`, 18/18 npm) — **published**
35. **M1b** — 6.32.x starter, MCP argument case, offline report — **landed** (#640)
36. **6.32.1** — offline decision report HTML (#641 → #642 → Publish `52180887325`, 18/18 npm) — **published**
37. **M2** — 6.33.0 AI SDK and Vitest compatibility matrices (#644 → #645 → Publish `52195152126`, 18/18 npm) — **published**
38. **M3** — 6.34.0 opt-in per-action prerequisite matching (#647 → #648 → Publish `52214837849`, 18/18 npm) — **published**
39. **v7** — 7.0.0 strict declared-check defaults and migration (#650 → #651 → #652 → Publish `52229843944`, 18/18 npm) — **published**
40. **7.0.1** — 7.0.x stabilization (#656–#666 → #667 → #668 → Publish `52476396412`, 18/18 npm) — **published**
41. **7.0.2** — remaining 7.0.x docs and recipe (#670–#671 → #672 → #673 → Publish `52585934750`, 18/18 npm) — **published**
42. **7.0.3** — reject malformed evalRun check entries (#678 → Publish `53071516024`, 18/18 npm) — **published**

## Claim discipline

- Synthetic verifier / stub controls ≠ actual Docker Collector or credentialed Elastic execution
- Recipe PASS ≠ external-effect, authorization, or native-browser proof ([KNOWN-ISSUES](../../KNOWN-ISSUES.md#deferred-p2-recipe-verifier-limitations))
- 7.0.3 is published. Do not treat missing partner worksheets as approval of external conformance claims.
- Re-query the npm registry (not only GitHub tags) before each patch allocation
- Email: artifact-first drafts only; no blast send
- Issues, PRs, and collaboration remain open as usual

## Stop rules

- No schema 1.1; no root OTel; no default network; no empty releases
- Trusted Publish only via `publish.yml`
- Keep draft [#513](https://github.com/rajudandigam/agent-inspect/pull/513) historical evidence URLs intact; do not treat it as a runtime release
- Do not merge [#505](https://github.com/rajudandigam/agent-inspect/pull/505) as-is (baseline stops at 6.31.23; superseded by published docs)
- Leave [#496](https://github.com/rajudandigam/agent-inspect/pull/496) / [#506](https://github.com/rajudandigam/agent-inspect/pull/506) failing while checks fail (grouped majors)
- Do not merge a second packed MCP harness; canonical script is `scripts/packed-mcp-sdk-e2e.mjs` (#494 closed)

## External stop marker

```text
LAST_PUBLISHED_RELEASE: 7.0.3
PENDING_PUBLISH: none
ACTIVE: behavioral-testing sequence complete; 7.0.3 published; Task D review-only (@rodrigogaraujo); leave #496/#506 red while CI fails
NEXT: 7.0.x stabilization; Indu v3 blocked; Frank acceptance API awaiting decisions (PROPOSED-527)
V7_IMPLEMENTATION: authorized
V7_PUBLICATION: per qualified cut; 7.0 requires the V7 checklist
EVIDENCE_GATE: not approved
ADOPTION_FREEZE: excluded
```

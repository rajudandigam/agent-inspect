# Release train state

> Operational pointer only. Git state, package manifests, tests, npm, tags, GitHub releases, and CI are authoritative.
>
> **Canonical roadmap:** [ROADMAP.md](./ROADMAP.md)

```yaml
baselineVersion: "6.31.48"
publishedVersion: "6.31.48"
pendingPublishVersion: null
currentTrain: "residual-after-63146"
trainStatus: "Published 6.31.48; Apurv MCP V2 callToolSignature Changeset ready on review/apurv-mcp-v2 for CI → Version Packages → Trusted Publish; #496/#506 left red"
executionMode: "maintainer-reviewed"
namedTrain: "residual-after-63146"
branch: "review/apurv-mcp-v2"
currentChunk: "Apurv MCP V2 options forwarding + McpTracedClient typing + packed dual-SDK e2e"
lastConfirmedCommit: "70fcbd0dd1e9fdb6374ce4817af81b373f27cc01"
lastValidationLevel: "Local: mcp tests 45/45; packed-mcp-sdk-e2e legacy+V2; test:all; coverage; fixtures; pack:smoke; compat:smoke; docs:check; npm pack --dry-run; git diff --check"
nextAction: "Push/merge Apurv MCP V2 PR after CI; merge Version Packages PR for patch; partner acceptance; leave #496/#506 red; #571 docs debt; no 6.32 without EVIDENCE_GATE"
pendingManualGate: "EVIDENCE_GATE not approved; Indu v3; #484/#437 partner fields; Frank PROPOSED-527 before public acceptance API"
deferredLimitations: "docs/KNOWN-ISSUES.md#deferred-p2-recipe-verifier-limitations"
githubIssues:
  "481": "closed — W01 Promptfoo identity"
  "482": "closed — W01 OTLP AnyValues"
  "483": "closed — W01 kit resolved pin"
  "490": "closed — W23A ROADMAP/COMPARE sync"
  "209": "open — packed OS/Node matrix; keep open; 6.31.17 includes #473; untested cells remain"
  "484": "open — W04; Prompt A + residuals shipped in 6.31.23; partner packet remains"
  "485": "open — W05; synthetic browser-mcp-observed-outcomes covers binding/forged-label/ablation; webmcp-native-evidence recipe now asserts outcomes+Evidence; packed-main gen_ai.tool.name probe OK; native Trip proof still host-blocked — do not close on maintainer-only synthetic runs"
  "486": "closed — W06 one-pass verifier + recipe shipped in 6.31.29"
  "487": "open — W27 private Promptfoo deps"
  "488": "closed — satisfied by scripts/packed-mcp-sdk-e2e.mjs; do not merge a second harness"
  "494": "closed — packed harness PR closed; canonical script is packed-mcp-sdk-e2e; Jan Windows historical measurement completed (not PENDING); #209 untested cells remain"
  "489": "open — W28 effect-label fixture"
  "491": "closed — valid-variable-paths recipe verified + indexed"
  "492": "closed — timeout-ledger recipe + saved probes shipped 6.31.27–6.31.29"
  "450": "open — W09 permission granted; partner Revera pending"
  "437": "open — W20A receipt/idempotency; C/D/E conformance fixtures landed via #579; field decisions remain"
  "571": "open — contributor guides still cite 6.7.x / freeze language; docs debt after 6.31.48"
canonicalRoadmap: "docs/implementation/ROADMAP.md"
activePlan: "docs/implementation/active/NEXT-RELEASES.md"
completedChunks:
  - "W02 proactive-ai-demo #6 #7 #8 merged"
  - "W01 Promptfoo/OTLP/kit (9bf8859e)"
  - "6.31.17 W26 marker + Windows #473 (#493 publish)"
  - "W00 Oct 7 reconcile"
  - "W03 packed-matrix honesty wording"
  - "W11 recovery replay green — skip empty 6.31.18"
  - "6.31.18–6.31.20 Fix-Owes + Oct 11 MCP/fixture owes"
  - "W23A #490 ROADMAP/COMPARE/active-plan pointer sync"
  - "6.31.21 MCP options+metadata compose; SDK Client TS; Roy O05 redelivery"
  - "6.31.22 Prompt A identity fidelity (#484 matrix) (3f02b619 → #502 → Publish)"
  - "6.31.23 Prompt A residuals — compare-before-bound + delivery_event_base (297b1f11 → #503 → Publish)"
  - "6.31.24 MCP runId and legacy slowest-path descriptions (9058e646 → #508 → Publish)"
  - "6.31.25 strict stack/errorStack/stackTrace redaction (67563a29 → #509 → Publish)"
  - "6.31.26 MCP isError tool-result outcome (4dc95886 → #510 → Publish)"
  - "6.31.27 timeout-ledger saved-trace verifier (473c9188 → #511 → Publish)"
  - "6.31.28 starter tool-before-answer orderRelations (e65e9445 → #512 → Publish 40939596146)"
  - "6.31.29 recipe evidence integrity (dcd714dc → #514 → Publish 40943406555)"
  - "6.31.30 Oct 29 Nest/HTML/Om + evidence packets (#515 → Publish 40965172063)"
  - "6.31.31 Oct 30 residuals R1–R6/N1–N2 (1ca1c119 → #516 → Publish 41174039799)"
  - "6.31.32 overnight #517/#518/#519/#520/#523 (d9ab3e98 → #524 → Publish 41220820360)"
  - "6.31.33 #521/#522 unfinished order + lookalike findings (b2adf039 → #525 → Publish 41226295704)"
  - "chunk 03 Nest SupportService consumption from saved evidence (N01–N08)"
  - "chunk 04 HTML lifecycle presentation join + CLI steps.orderRelations docs"
  - "chunk 05 Om wait/readiness diagnostics"
  - "chunk 06 timeout-ledger terminology"
  - "chunk 07 #494 packed-mcp-sdk reconcile note (canonical packed-mcp-sdk-e2e; #494 closed)"
  - "chunk 08 Roy -003 OTLP identity packet"
  - "chunk 09 PROPOSED #437 receipt contract (awaiting maintainer fields)"
  - "chunk 10 Indu v3 BLOCKED — exact artifact missing"
  - "chunk 11 #487 dependency decision — no safe slice"
  - "chunk 12A #491 audit — ready for maintainer closure review"
  - "6.31.38 C0+C0P verified-tarball Trusted Publish"
  - "6.31.39 C1a #544 + C1b #543 token-budget fail-closed"
  - "6.31.40 open-PR triage — #559/#558 traceSafety + #547/#533 LangChain tokenUsage (Publish 44942237531)"
  - "N1 malformed token-budget fail-closed (6.31.41 Publish 45112687091)"
  - "N2 eval/check logical-call token-budget parity (6.31.42 Publish 45259714561)"
  - "N3 ordering/refund + Frank cases (6.31.43 Publish 45294868131)"
  - "N4 Gary/Uduak/Roy/Om saved-evidence repairs (6.31.44 Publish 45300605347)"
  - "N5 Kyle timeout correlated read-back (6.31.45 Publish 45304159487)"
  - "N6 Frank acceptance design (PROPOSED-527; no public API)"
  - "N7 docs/diagnostics + finding preview bounds (6.31.46 Publish 45307089586)"
  - "P1 CI evidence-binding suite/gate (6.31.47 Publish 47049943012 + recovery 47052369391)"
  - "Community triage #573–#575/#578/#579 (6.31.48 Publish 47688706906 + recovery 47690467387)"
queuedChunks:
  - "W04/#484 partner acceptance of -003 packet"
  - "W05/#485 residual if any after Om diagnostics"
  - "W22 C10 Elastic / Collector Docker when credentials"
  - "F1–F5 recipe-verifier P2 qualification when selected"
  - "6.32.0 external-evidence gate (BLOCKED)"
blockedTrains:
  - "v7.0.0 (assessment only — V7_DECISION: NO-GO)"
  - "6.32.0 until EVIDENCE_GATE approved"
amendments:
  - "Adoption freeze excluded"
  - "2026-11-21 6.31.40 published (Trusted Publish 44942237531); #548 superseded; leave #496/#506 red"
  - "2026-11-22 6.31.41 published (Trusted Publish 45112687091); N1 malformed budget fail-closed"
  - "2026-11-23 6.31.42 published (Trusted Publish 45259714561); N2 eval/check logical-call token-budget parity"
  - "2026-11-23 6.31.43 published (Trusted Publish 45294868131); N3 unfinished-after order + refund identity joins"
  - "2026-11-24 6.31.44 published (Trusted Publish 45300605347); N4 Gary/Uduak/Roy/Om saved-evidence repairs"
  - "2026-11-24 6.31.45 published (Trusted Publish 45304159487); N5 Kyle timeout correlated read-back"
  - "2026-11-24 6.31.46 published (Trusted Publish 45307089586); N6 design + N7 docs/diagnostics"
  - "2026-11-25 docs reconcile: #494 closed; Jan Windows historical; F1–F5 documented in KNOWN-ISSUES"
  - "2026-12-06 6.31.48 published (Trusted Publish 47688706906 + recovery 47690467387); community CLI/MCP/#437; leave #496/#506/#513; #571 open"
worktreeIgnoreOnly:
  - ".redstamp/"
  - "redstamp-proposal-issue-body.md"
stopMarker: |
  LAST_PUBLISHED_RELEASE: 6.31.48
  PENDING_PUBLISH: none
  ACTIVE: residual maintenance + partner acceptance; leave #496/#506 red while CI fails
  NEXT: no 6.32 without EVIDENCE_GATE; F1–F5 when selected; #571 docs debt
  V7_DECISION: NO-GO
  EVIDENCE_GATE: not approved
  ADOPTION_FREEZE: excluded
updatedAt: "2026-12-06"
```

# Roadmap

AgentInspect is the **local evidence debugger and trajectory-test toolkit** for TypeScript AI agents: capture a framework-faithful execution tree, evaluate it with TraceFacts and TraceContract, produce share-checked Evidence v2, and optionally inspect the same local facts over read-only MCP—without a collector, account, or default upload.

**Product loop:** faithful local capture → TraceFacts → deterministic trajectory checks → share-checked portable evidence → local read-only coding-agent access.

This public roadmap describes direction — not a delivery guarantee. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md), [docs/KNOWN-ISSUES.md](docs/KNOWN-ISSUES.md), and [docs/SUPPORT-LEVELS.md](docs/SUPPORT-LEVELS.md).

**Principles:** CLI-first · TypeScript-first · dependency-light · safe-by-default · framework-aware but not framework-locked · no vendor upload by default · no maintainer-hosted SaaS dashboard · depth before breadth.

---

## Current — published `7.0.3`

**Current release line:** **7.0.3** (eighteen fixed-group public packages). Persisted schema **1.0**. Node.js **≥ 20**. **MIT**. Actively maintained.

Core boundary frozen; evidence-backed **security, correctness, compatibility, interoperability, and public-truth patches** remain active. Implementation of the local behavioral-testing sequence is authorized. Retained-use / conformance claims stay gated on accepted external evidence. **7.0 publication requires the V7 migration, parity, and release checklist**.

| Release | Theme | Status |
| ------- | ----- | ------ |
| **6.19.0**–**6.31.54** | Stability, sharing, Evidence, and local trajectory patches | Published |
| **6.32.0** | Opt-in strict contract validation | Published |
| **6.32.1** | Offline decision report HTML | Published |
| **6.33.0** | AI SDK and Vitest qualification | Published |
| **6.34.0** | Opt-in per-action prerequisite matching | Published |
| **7.0.0** | Strict declared-check defaults | Published |
| **7.0.1** | 7.0.x stabilization | Published |
| **7.0.2** | Key-based local redaction guidance and Python OTLP recipe | Published |
| **7.0.3** | Reject malformed evalRun check entries before evaluation | Published |

```text
LAST_PUBLISHED_RELEASE: 7.0.3
ACTIVE: behavioral-testing-v7-sequence
V7_IMPLEMENTATION: authorized
V7_PUBLICATION: per qualified cut; 7.0 requires the V7 checklist
EVIDENCE_GATE: not approved
```

Train state: [docs/implementation/RELEASE-TRAIN-STATE.md](docs/implementation/RELEASE-TRAIN-STATE.md).
Canonical maintainer roadmap: [docs/implementation/ROADMAP.md](docs/implementation/ROADMAP.md).
Sequence decision: [docs/implementation/active/V7-SEQUENCE-DECISION.md](docs/implementation/active/V7-SEQUENCE-DECISION.md).

---

## Later — gated major

A major `7.0` is **not published**. Publication requires the V7 migration, parity, rollback, and release-qualification checklist. External conformance claims remain unapproved until [docs/implementation/active/EXTERNAL-ACCEPTANCE-GATE.md](docs/implementation/active/EXTERNAL-ACCEPTANCE-GATE.md) is satisfied.

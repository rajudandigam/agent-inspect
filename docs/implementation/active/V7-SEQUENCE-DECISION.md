# Behavioral-testing sequence decision

**Date:** 2026-12-23  
**Approver:** repository maintainer  
**Baseline:** published `agent-inspect@6.31.52` (eighteen fixed-group packages); source `main` at the 0A commit  
**Supersedes:** current-status `V7_DECISION: NO-GO`; the 6.32.0 Changeset prohibition in [EXTERNAL-ACCEPTANCE-GATE.md](./EXTERNAL-ACCEPTANCE-GATE.md); “do not implement v7” in [EXECUTION-PLAN.md](./EXECUTION-PLAN.md); assessment-only v7 language in [V7-READINESS-ASSESSMENT.md](./V7-READINESS-ASSESSMENT.md) and [../V7-READINESS-ASSESSMENT.md](../V7-READINESS-ASSESSMENT.md)

This is the current authority for implementation sequencing. Dated historical amendments remain historical.

## Decision

Maintainers may implement the local behavioral testing sequence. 6.32 is retargeted to opt-in contract validation. The new minor follows product and release checks. The earlier worksheet requirement continues to govern the specific external conformance claims it evaluates. No new partner acceptance or retained deployment is asserted. Each npm cut still follows Changesets, qualification, and Trusted Publishing. 7.0 publication remains gated on the 7.0 migration, parity, and release checklist.

```text
LAST_PUBLISHED_RELEASE: 6.31.52
V7_IMPLEMENTATION: authorized
V7_PUBLICATION: per qualified cut; 7.0 requires the V7 checklist
GATE_632: retargeted to opt-in strict contract validation
EVIDENCE_GATE: not approved — external conformance claims only
ADOPTION_FREEZE: excluded
```

## What this authorizes

- 6.31.x correctness, sharing, examples, identity, compatibility, and recipe-verifier patches.
- Implementation of the 6.32 opt-in strict-validation preview, 6.33 stack qualification, 6.34 per-action preview, and later 7.0 default promotion after those previews pass.
- Opening a 6.32 Changeset after the 6.32 product and release checks pass. The old external-acceptance worksheet is no longer a Changeset prerequisite.

## What this does not authorize

- Marking `EVIDENCE_GATE` approved.
- Fabricating partner acceptance, retained CI use, production deployment, or adoption metrics.
- Schema 1.1, hosted SaaS, default network, local `npm publish`, or empty releases.
- Treating recipe PASS as external-effect or authorization proof.
- Closing `#484`, `#437`, `#450`, or `#209` without their own evidence.
- Autonomous-release-train mode. Execution stays maintainer-reviewed unless a later named train is authorized.

## Remaining evidence

| Item | Status |
| --- | --- |
| External / partner conformance worksheet | Missing; claims stay unasserted |
| `#484` / `#437` / `#450` | Open |
| `#209` packed OS/Node matrix | PARTIAL |
| F1–F5 recipe-verifier limits | Open until paired tests pass |
| Task D LangChain model-precedence | Separate review |

## Sequence labels

Slot numbers are planning labels. Allocate the next unused npm version after registry and Changesets checks.

| Label | Focus |
| --- | --- |
| 6.31.53 | Share/strict JSONL marker removal or fail-closed export |
| 6.31.53 or next patch | Custom HTML manifest identity |
| 6.31.54 | Executable installed-package examples |
| 6.31.55 | Retry / attempt identity |
| 6.31.56 | Model and usage fidelity |
| 6.31.57–58 | F1–F5 recipe verifiers |
| 6.32 | Opt-in strict contract validation |
| 6.33 | AI SDK and Vitest qualification |
| 6.34 | Opt-in per-action prerequisite matching |
| 7.0 | Strict declared-check defaults after migration proof |

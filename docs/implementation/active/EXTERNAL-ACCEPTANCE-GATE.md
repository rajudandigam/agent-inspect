# External acceptance gate

**Train:** `behavioral-testing-v7-sequence`
**Worksheet date:** 2026-09-28 (retargeted from obsolete 6.18.0 gate text)
**Amendment:** 2026-12-23 — [V7-SEQUENCE-DECISION.md](./V7-SEQUENCE-DECISION.md) retargets 6.32.0 to opt-in contract validation. This worksheet no longer blocks 6.32 implementation or a 6.32 Changeset. It still governs external conformance claims.

**Rule:** Do not assert partner acceptance, retained deployment, or external conformance unless this gate is satisfied. Stability patches and the retargeted 6.32 minor follow product and release checks.

**Status:** **not approved** (`EVIDENCE_GATE: not approved`)

## Required evidence (must be real; do not fabricate)

| Gate | Status | Notes |
|------|--------|-------|
| External / partner acceptance against published baseline (≥ 6.31.15) | **Missing** | No retained partner attestation worksheet under `docs/adoption-evidence/` for a post-6.31 rerun |
| Compatibility/provenance check across the 18-package fixed group | Present in CI (`linked-versions`, pack smoke, Trusted Publishing) | Does not substitute for external acceptance |
| Public copy remains free of soft-launch / waiting language | Present | Enforced by `repo:health` |
| Offline verifier false-greens from 6.31.15 closure audit closed (C01, C07–C09, C11) | **In progress** | Required before treating destination integrations as acceptance-ready; still not a substitute for partner attestation |

## Decision

**Do not claim external acceptance.** Continue the authorized 6.31.x and later sequence on `main`. A missing worksheet does not freeze implementation and does not approve conformance claims.

## What would unblock external conformance claims

A public-safe worksheet under `docs/adoption-evidence/` with:

- anonymous-or-named partner class (NestJS/LangGraph or equivalent);
- AgentInspect version under test (≥ current published `6.31.x`);
- pass/fail for trajectory gate + Evidence verify;
- redacted artifact paths (no private traces committed).

Historical note: an earlier worksheet titled `6.18.0` instructed maintainers to remain on `6.17.1`. That instruction is obsolete; do not use it for current release decisions.

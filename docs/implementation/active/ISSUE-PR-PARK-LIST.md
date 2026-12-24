# Issue / PR park list

Recommendations only — do not close/comment without maintainer authorization.

| Item | Recommendation | Rationale |
| --- | --- | --- |
| **PR #422** OrcaReplay compare | Request factual edits before merge | Bounded-preview wording; no drift-prone install claims; replay ≠ determinism / not AgentInspect replay |
| **#209** packed-consumer matrix | **Keep open** | PARTIAL; Windows Node 24/npm 12 validated; broader matrix unfinished |
| **#65** / **#66** / **PR #295** VS Code | Park/close unless Marketplace owner exists | Unpublished / deferred |
| **#115** / **PR #142** ADPA recipe | Park/close unless active design partner | No current partner gate |
| **Dependabot #373** (dev majors) | Do **not** merge as one event | Split Changesets / TypeScript / Vitest / Tailwind / Node types |
| Other Dependabot action majors (**#367–#372**) | Review/split independently | Not a single train gate |

## Product decision reminders

- VS Code Marketplace: deferred / not publishing
- Retained-use claims: `BLOCKED_ON_EXTERNAL_EVIDENCE`
- Check pass ≠ every possible rule/effect evaluated
- v7: implementation authorized by [V7-SEQUENCE-DECISION.md](./V7-SEQUENCE-DECISION.md); external claims remain unapproved

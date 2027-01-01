# Active execution plan — post-6.31.33

**Train:** `behavioral-testing-v7-sequence`
**Authority:** [V7-SEQUENCE-DECISION.md](./V7-SEQUENCE-DECISION.md) · [../ROADMAP.md](../ROADMAP.md) · [NEXT-RELEASES.md](./NEXT-RELEASES.md)
**Baseline:** published `agent-inspect@7.0.3` (all 18) · **7.0.3 evalRun check-entry validation published** · **behavioral-testing sequence complete**

## Scope

1. Partner acceptance follow-through (#484 path-scrubbed `-003`, #437 fields) without fabricating results. Jan Windows measurement is **historical** (completed); #209 untested cells remain open.
2. F1–F5 recipe-verifier holds are closed; continue the authorized 6.32/v7 sequence ([KNOWN-ISSUES](../../KNOWN-ISSUES.md#deferred-p2-recipe-verifier-limitations))
3. **6.32.0** opt-in strict contract validation — **published**
4. **M1b** 6.32.x starter, MCP argument case, and offline report — **landed** (#640)
5. **6.32.1** offline decision report HTML — **published**
6. **M2** AI SDK and Vitest compatibility matrices — **published in 6.33.0**
7. **M3** opt-in per-action prerequisite matching — **published in 6.34.0**
8. **V7** strict declared-check defaults and migration — **published in 7.0.0**; 7.0.x stabilization — **published in 7.0.1**; remaining README/recipe patch — **published in 7.0.2**; evalRun check-entry validation — **published in 7.0.3**
9. Routine maintainer patches, docs, and collaboration continue as usual

## Explicit non-goals

- Local `npm publish`
- Schema 1.1 / hosted SaaS / default network / CoT capture / pricing engine / replay / retry execution
- Merging grouped Dependabot majors without dedicated migrations (#496 / #506 remain red while checks fail — do not merge)
- Fabricating retained-use or external conformance evidence
- Publishing 7.0 before the V7 migration, parity, and release checklist
- Blast email sends (artifact-first drafts only when authorized)
- Blindly merging docs PRs that stop at an older baseline (e.g. #505 → 6.31.23)
- Merging a second packed MCP harness (#494 closed; canonical: `scripts/packed-mcp-sdk-e2e.mjs`)

## Chunks

See [NEXT-RELEASES.md](./NEXT-RELEASES.md) and [../CURRENT-TASK.md](../CURRENT-TASK.md).

## Stop rule

Trusted Publish each release when Changesets/npm/tags agree. Do not mark `EVIDENCE GATE APPROVED` from private case studies alone. Sequence authority: [V7-SEQUENCE-DECISION.md](./V7-SEQUENCE-DECISION.md).

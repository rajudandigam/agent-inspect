# OSS contributor roadmap

Contributor-facing view of where AgentInspect is and where community help fits. The public sequencing lives in [ROADMAP.md](../../ROADMAP.md); this page translates it into contribution opportunities.

## Where we are

- **Current npm release:** **6.31.54** — eighteen linked public packages, persisted trace schema **1.0**, Node `>=20`.
- **v4–v6 trains (workspace, suites/cohorts/gates, self-hosted Studio and standards):** shipped.
- **Now:** correctness, compatibility, sharing, evidence, docs, and contributor experience on the active 6.31.x line. Prefer evidence/docs/fixtures over new product surfaces.
- **v7:** implementation of the local behavioral-testing sequence is authorized; **7.0 publication** requires the V7 checklist.
- **External claims:** remain gated. Do not fabricate retained-use or partner evidence.

## What contribution looks like now

| Area | Community opportunity | Example live issues |
| ---- | --------------------- | ------------------- |
| Golden Path & Examples | VS Code onboarding screenshots/GIF | [#65](https://github.com/rajudandigam/agent-inspect/issues/65) |
| Packed-consumer matrix | Cross-platform packed-consumer and root-subpath evidence | [#209](https://github.com/rajudandigam/agent-inspect/issues/209) |
| Blocked / gated | VS Code sample-trace command; ADPA recipe | [#66](https://github.com/rajudandigam/agent-inspect/issues/66), [#115](https://github.com/rajudandigam/agent-inspect/issues/115) |

Runtime, schema, and release implementation remain **maintainer-owned**; contributor value is in tests, fixtures, docs, examples, adapters, and standards interop. Behavior changes need explicit maintainer sign-off on the issue first.

Batch map: [CREATED-OSS-ISSUES-6.7.3-02.md](./CREATED-OSS-ISSUES-6.7.3-02.md) · indexes: [GOOD-FIRST-ISSUES.md](./GOOD-FIRST-ISSUES.md) · metrics: [OSS-METRICS.md](./OSS-METRICS.md)

## Contribution lanes

See [CONTRIBUTOR-LANES.md](./CONTRIBUTOR-LANES.md) for the active lanes and their starting points.

## Non-goals

No hosted SaaS, no production APM replacement, no default vendor upload, no replay-by-default, no cost analytics engine. The self-hosted, customer-owned Studio is in scope; a hosted dashboard service is not. AgentInspect complements platforms like LangSmith, Langfuse, Braintrust, Phoenix, and OpenTelemetry — it does not replace them.

## Related

- [GOOD-FIRST-ISSUES.md](../../GOOD-FIRST-ISSUES.md)
- [ISSUE-TRIAGE.md](./ISSUE-TRIAGE.md) (maintainer task list)
- [PROJECT-VISION.md](./PROJECT-VISION.md)

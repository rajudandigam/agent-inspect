# Good first issues

Curated entry points for contributors. Expanded notes: [docs/community/GOOD-FIRST-ISSUES.md](docs/community/GOOD-FIRST-ISSUES.md). First contributor PR flow: [docs/community/FIRST-PR-WALKTHROUGH.md](docs/community/FIRST-PR-WALKTHROUGH.md).

**Comment on a live issue before opening a PR.** AgentInspect ships eighteen linked public packages on the **6.31.x** release line (persisted schema 1.0; see [ROADMAP.md](ROADMAP.md)). Issues, PRs, and collaboration are open — preferred community work is correctness, portability, evidence, tests, fixtures, docs, and contributor experience rather than new public packages or schema changes.

## Find live work

The issue tracker is the source of truth; this file never supersedes it.

- [Ready community work](https://github.com/rajudandigam/agent-inspect/issues?q=is%3Aissue+is%3Aopen+label%3Acommunity-owned+label%3Astatus%3Aready) — `community-owned` + `status:ready`
- [Good first issues](https://github.com/rajudandigam/agent-inspect/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
- [All open issues](https://github.com/rajudandigam/agent-inspect/issues)

Before starting, read the issue's maintainer notes and check nobody has already claimed it in the comments.

## Open community issues

| Issue | Title | Status / notes |
| ----- | ----- | -------------- |
| [#65](https://github.com/rajudandigam/agent-inspect/issues/65) | VS Code extension onboarding screenshots/GIF | `good first issue`, `status:ready` |
| [#209](https://github.com/rajudandigam/agent-inspect/issues/209) | Complete the 6.18 cross-platform packed-consumer and root-subpath matrix | `community-owned`, `status:ready`, `difficulty:advanced` |

## Blocked or gated (not ready to pick up)

| Issue | Notes |
| ----- | ----- |
| [#66](https://github.com/rajudandigam/agent-inspect/issues/66) | VS Code: open sample trace command (`status:blocked`) |
| [#115](https://github.com/rajudandigam/agent-inspect/issues/115) | ADPA recipe (`status:blocked`, design-partner gated) |

Historical pre-v7 batch record (`#151`–`#169`, closed): [docs/community/CREATED-OSS-ISSUES-6.7.3-02.md](docs/community/CREATED-OSS-ISSUES-6.7.3-02.md).

## Maintainer-owned (do not pick first)

Unified persisted event model, schema evolution, redaction/security internals, package export policy, official adapter internals, OTLP sink architecture, release process. See [docs/community/CONTRIBUTOR-ROLES.md](docs/community/CONTRIBUTOR-ROLES.md).

## Before you pick an issue

1. **Comment** on the live issue with your plan.
2. Read [CONTRIBUTING.md](CONTRIBUTING.md) validation commands.
3. **Redact** traces before sharing — [docs/SAFE-TRACE-SHARING.md](docs/SAFE-TRACE-SHARING.md).
4. No new root runtime dependencies, no Changesets, no version bumps.
5. Do **not** fabricate external pilot evidence or mark pre-v7 evidence rows complete.

Historical contributor issue wording lives in Git history (removed from the active tree in `6.16.1`). Prefer live GitHub issues.

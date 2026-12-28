# Cross-platform packed consumer matrix

**Status:** PARTIAL — evidence from maintainer CI + local smoke scripts; not a full OS×Node grid.  
**Authority:** [implementation/ROADMAP.md](./implementation/ROADMAP.md) · [STABILITY-BASELINE.md](./STABILITY-BASELINE.md)
**Date:** 2026-10-31 · CI primary `agent-inspect@6.31.33`; Windows dated rows below are **historical measured** runs only; first **released** Windows `--policy` drive-path fix is **6.31.17** (keep #209 open). Post-N1 packed MCP SDK Windows rerun measured on native Windows 11 — see [PR-494-PACKED-MCP-SDK-HARNESS-RECONCILE.md](./evidence/PR-494-PACKED-MCP-SDK-HARNESS-RECONCILE.md).

## Method

| Source | What it proves |
|--------|----------------|
| GitHub Actions `CI` / `Publish` on `ubuntu-latest` + Node **22** | typecheck, unit, size, release-train gates |
| `pnpm pack:smoke` (`scripts/package-smoke.mjs` + packed E2E scripts) | packed tarball install; root ESM/CJS; manifest-driven JS/type target presence and ESM/CJS loading for every concrete public root subpath; optional-package and packed E2E paths |
| `pnpm compat:smoke` (`scripts/compat-smoke.mjs`) | ESM/CJS consumer fixtures, semantic public-subpath imports, Jest-style CJS, `ts-jest` **Node16**, CLI bin help |

Do **not** infer untested cells as supported.

## Matrix

| Dimension | Claimed target | Evidence | Result |
|-----------|----------------|----------|--------|
| Node 20 | engines `>=20` | engines field; not separately matrixed in CI | **DECLARED** / CI not multi-version |
| Node 22 | CI primary | GHA typecheck/unit/publish | **PASS** |
| Node 24 | Desired | 2026-09-28 native Windows packed-consumer run below; not in GHA matrix | **PASS** for the executed root/subpath slice |
| Node 26 | Desired | 2026-10-31 native Windows packed MCP SDK run below; not in GHA matrix | **PASS** for the packed MCP real-SDK harness slice |
| ESM | Supported | pack + compat smoke | **PASS** (CI Linux) |
| CJS | Supported | pack + compat smoke | **PASS** (CI Linux) |
| TypeScript Node16 / NodeNext | Supported | compat `ts-jest-node16`; docs recommend NodeNext/Node16 | **PASS** (fixture) |
| npm consumer | Supported | pack/compat install via npm tarball | **PASS** |
| pnpm consumer | Supported | monorepo + docs guide; CI uses pnpm | **PASS** (repo) / clean consumer **DOCUMENTED** |
| Linux | Supported | GHA ubuntu | **PASS** |
| macOS | Supported intent | Maintainer local Darwin; not GHA matrix | **PARTIAL** |
| Windows | Supported intent | 2026-09-28 and 2026-10-31 manual native Windows evidence below; not in GHA matrix | **PASS** for the #209 root/subpath and packed MCP real-SDK harness; broader matrix **PARTIAL** |
| Jest 29 / 30 | Reporters packed | pack smoke Jest reporter import | **PARTIAL** (import smoke, not full Jest version matrix) |
| Vitest | 2.1.9 / 3.2.6 / 3.2.7 / 4.1.12 / 5.1.2 | `pnpm compat:vitest-matrix` on macOS: Node 24.24.0 (all rows), Node 22.22.3 (Vitest 2 and 3), Node 20.19.6 (Vitest 2.1.9) | **PASS** for the executed packed rows; Windows Vitest matrix **UNTESTED** this cut |
| AI SDK | 6.0.111 / 6.0.210 / 6.0.354 / 7.0.0 / 7.1.20 / 7.1.21 | `pnpm compat:ai-sdk-matrix` on macOS: Node 22.22.3 and 24.24.0 (all rows), Node 20.19.6 (AI SDK 6) | **PASS** for the executed packed rows; Windows AI SDK matrix **UNTESTED** this cut |

## Dated evidence

| Date | OS | Node | Package managers | Package | Root ESM | Root CJS | Public subpaths ESM | Public subpaths CJS | Result |
|------|----|------|------------------|---------|----------|----------|---------------------|---------------------|--------|
| 2026-08-26 | Native Windows; registry product `Windows 10 Home`, display `25H2`, build `26200.9168` | `v24.13.0` | `pnpm 9.15.0`; `npm 11.17.0` | `agent-inspect@6.17.3` | **PASS** | **PASS** | **PASS** (10/10) | **PASS** (10/10) | `pack:smoke` + `compat:smoke` **PASS** |
| 2026-09-13 | Native Windows 11 (NT 10.0.26200, X64) | `v24.19.0` | `pnpm 9.15.0`; `npm 12.0.2` | `agent-inspect@6.29.0` | **PASS** | **PASS** | **PASS** (10/10) | **PASS** (10/10) | `pack:smoke` + `compat:smoke` **PASS** (all 17 optional packages OK, native `better-sqlite3` rebuild OK with npm 12 allowScripts) |
| 2026-09-28 | Native Windows 11 (NT 10.0.26200, X64) | `v24.19.0` | `pnpm 9.15.0`; `npm 12.0.2` | `agent-inspect@6.31.11` | **PASS** | **PASS** | **PASS** (10/10) | **PASS** (10/10) | `pack:smoke` + `compat:smoke` **PASS** (all 17 optional packages OK, unit suite 309/309 PASS). Historical packed-consumer evidence only — does **not** claim the later Windows `--policy` drive-path fix |
| 2026-10-31 | Native Windows 11 (NT 10.0.26300, X64) | `v26.13.0` | `pnpm 12.16.1`; `npm 12.2.1` | `agent-inspect@6.31.33` + `@agent-inspect/mcp@6.31.33` | **PASS** | **PASS** | **PASS** (packed real `@modelcontextprotocol/sdk@1.31.0` Client ESM) | **PASS** (packed real `@modelcontextprotocol/sdk@1.31.0` Client CJS) | `pnpm run build && node scripts/packed-mcp-sdk-e2e.mjs` **PASS** (all assertions M01–M14, strict `.mts`/`.cts` consumers, zero outside warnings, saved JSONL tool list and server name). Does not close #209 |

The 2026-09-28 Windows + Node 24 row re-validates the root packed-consumer,
public-root-subpath, and full optional-package suite for issue #209 on the **6.31.11**
baseline. The CLI `--policy` Windows drive-path fix landed on main as [#473](https://github.com/rajudandigam/agent-inspect/pull/473) and first ships in the **released** package set **6.31.17**; do not close #209 on matrix wording alone. The 2026-10-31 Windows + Node 26 row validates the canonical real-SDK packed harness (`scripts/packed-mcp-sdk-e2e.mjs`) on release **6.31.33** across ESM, CJS, and strict `.mts`/`.cts` consumers (resolving the pending measurement from [PR-494-PACKED-MCP-SDK-HARNESS-RECONCILE.md](./evidence/PR-494-PACKED-MCP-SDK-HARNESS-RECONCILE.md)). Broader cross-OS automation remains PARTIAL, and the macOS status is unchanged.

## Retention

Keep this document updated when CI adds OS/Node matrix jobs. Untested cells stay **UNTESTED**, never greenwashed.

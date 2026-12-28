# Support levels

Canonical maturity labels for AgentInspect public packages and major surfaces (fixed release line through **6.25.x** stability baseline).

## Definitions

| Level | Meaning |
| ----- | ------- |
| **Stable** | Core contracts intended for long-term use; breaking changes require a major version |
| **Supported** | Officially maintained; API may evolve with minors; documented and tested |
| **Beta** | Useful and tested; API or UX may change; known limitations disclosed |
| **Preview** | Early surface; expect gaps; not for production-critical workflows alone |
| **Experimental** | Research / extension; may be removed or redesigned |

## Package matrix (fixed release line)

| Package / surface | Level |
| ----------------- | ----- |
| `agent-inspect` core schema, readers, writers, inspection CLI | Stable |
| Redaction engine / `@agent-inspect/redact` | Stable |
| Deterministic checks (`agent-inspect/checks`) | Stable |
| Official adapters (ai-sdk, openai-agents, langchain / LangGraph fidelity classes) | Supported |
| Vitest / Jest reporters | Supported |
| `@agent-inspect/harness` | Supported |
| Workspace / bundles / observed outcomes / Evidence v2 | Supported |
| TraceFacts programmatic API | Beta |
| TraceContract API | Beta |
| Suites / cohorts / gates | Beta |
| `@agent-inspect/index-sqlite` | Beta |
| `@agent-inspect/viewer` | Beta |
| `@agent-inspect/adapter-sdk` / plugins | Beta |
| `@agent-inspect/studio` | Beta |
| Studio HTTP / GitHub ingest | Preview |
| `@agent-inspect/mcp-server` (read-only MCP) | Preview |
| Standards round-trip / Collector–Phoenix external proof | Preview |
| Vitest/Jest TraceContract matchers (`toPassTraceContract`, `toHaveRequiredTool`) | Experimental |

Part of the fixed AgentInspect release line — see the npm badge for the current version.

> Every level in this matrix must be one of the Definitions levels above, and `docs/product/PUBLIC-PRODUCT-FACTS.json` `matchers.status` must match the matchers row here. `pnpm public-truth:check` enforces both; update the doc and the facts file together.

## Compatibility inventory before 7.0

This inventory records the published **6.34.0** baseline. It does not promote or demote any surface. All 18 public packages below remain in the fixed release group. Upgrade and roll back the packages used by a consumer together.

| Package | Current support level | Declared peer dependencies |
| --- | --- | --- |
| `agent-inspect` | Stable | None |
| `@agent-inspect/langchain` | Supported | `@langchain/core` `^1.0.0` |
| `@agent-inspect/tui` | Supported | None |
| `@agent-inspect/ai-sdk` | Supported | `ai` `^6.0.111 || ^7.0.0` |
| `@agent-inspect/openai-agents` | Supported | `@openai/agents` `^0.12.0` |
| `@agent-inspect/redact` | Stable | None |
| `@agent-inspect/guardrails` | Supported | None |
| `@agent-inspect/circuit` | Supported | None |
| `@agent-inspect/eval` | Supported | None |
| `@agent-inspect/vitest` | Supported (reporter) · Experimental (matchers) | `vitest` `^2.1.0 || ^3.2.6 || ^4.1.12 || ^5.1.2` |
| `@agent-inspect/jest` | Supported (reporter) · Experimental (matchers) | `jest` `^29.0.0 || ^30.0.0` |
| `@agent-inspect/mcp` | Supported | None |
| `@agent-inspect/viewer` | Beta | None |
| `@agent-inspect/mcp-server` | Preview | None |
| `@agent-inspect/adapter-sdk` | Beta | None |
| `@agent-inspect/harness` | Supported | None |
| `@agent-inspect/index-sqlite` | Beta | None |
| `@agent-inspect/studio` | Beta | None |

| Surface | Current level | Compatibility boundary |
| --- | --- | --- |
| Core schema, readers, writers, inspection CLI | Stable | Current writer uses schema 1.0; global/manual writes remain 0.1; readers retain 0.1, 0.2, and 1.0. Node.js `>=20`, ESM, CJS, and declarations remain supported. |
| Redaction engine | Stable | Redaction, sharing, and size checks remain in force. |
| Deterministic checks, `runTraceChecks`, `evalRun` | Stable / Supported | Existing check defaults, report-only calls, and ordering remain unchanged. |
| TraceContract definition and evaluation, including `evaluateTraceContractRead` | Beta | 6.34.0 ignores unknown declaration keys by default. `{ strict: true }` previews rejection of unknown keys, malformed rules, and empty policies. |
| `evaluateTraceContractDecision`, `evalTraceContract` | Experimental | Opt-in strict validation in 6.34.0; decision schema is independently versioned as 1.0. |
| Vitest and Jest `toPassTraceContract` | Experimental | Opt-in strict validation in 6.34.0. |
| `validateTraceContractDeclaration`, `compareTraceContractModes` | Experimental | Raw validation and explicit legacy-versus-strict comparison remain available. |
| CLI `check --config` | Stable CLI | Already rejects unknown keys and empty policies. |
| `steps.prerequisite` | Experimental | Opt-in per-action rule introduced in 6.34.0. |
| Evidence v2 contract snapshots | Supported | Canonicalization version 1 preserves existing snapshot digests. |
| Suites, cohorts, gates, TraceFacts | Beta | Existing behavior and support levels remain. |
| Read-only MCP server, Studio HTTP / GitHub ingest | Preview | Existing behavior and support levels remain. |

Making strict validation the default for declared TraceContract checks changes documented caller behavior: a malformed or empty policy that previously passed can fail. That change requires a major version. The proposed scope is limited to the declared-check APIs above. Explicit `{ strict: false }` retains the 6.x behavior as a migration fallback. No package removal, trace migration, or peer-range change is proposed.

A contract already normalized by 6.x may have discarded unknown keys. Validating that normalized object cannot recover the original declaration; review the original policy source during migration.

## Changing a level

A level is stated in two places, and they must not disagree: the row above, and
the `**Support level:**` line in the package's own README (which is what npm
shows). `pnpm package-readmes:check` enforces the agreement and runs as part of
`pnpm docs:check`.

To promote or demote a surface:

1. Edit the row in the matrix above.
2. Edit the `**Support level:**` line in the affected public README: `README.md`
   for the root `agent-inspect` package, or `packages/*/README.md` for scoped packages.
3. Run `pnpm package-readmes:check`.

The check also reports packages whose level is **unenforced** — those the matrix
above does not name, so the README is their only source. Adding a row that names
the package (in backticks) puts it under enforcement.

It rejects an absolute "no network" claim from any surface
[NETWORK-BEHAVIOR.md](./NETWORK-BEHAVIOR.md) records as making network calls, so
a promotion that changes network behavior cannot leave a stale guarantee on npm.

## Public package groups (presentation only)

Physical packages stay the fixed group of 18. Outreach/install kits group them as:

1. **Core kit** — `agent-inspect` (+ CLI)
2. **Framework kit** — official adapters matching your stack
3. **CI / Evidence kit** — checks, gates, reporters, Evidence v2 workflows

See [INSTALL-KITS.md](./INSTALL-KITS.md).

## Compatibility promise

- Persisted schema **1.0**; v0.1 / v0.2 / 1.0 traces remain readable
- Optional packages do not add root/core runtime dependencies
- Network behavior is explicit (see [NETWORK-BEHAVIOR.md](./NETWORK-BEHAVIOR.md))
- Every Supported official adapter honors the same capture contract — `metadata-only` default, opt-in bounded `preview`, redaction before persistence, shared diagnostic codes — enforced by a cross-adapter conformance matrix (see [ADAPTERS.md](./ADAPTERS.md#shared-adapter-capture-contract-preview))

## Promotion criteria

A surface moves up only with tests, docs, packed smoke where relevant, real-project or external retained use where required for Supported/Stable, and honest limitation disclosure — not changelog marketing alone.

Executable integration claims for the current stability train (including pending Docker/Elastic rows) live in [implementation/TESTED-SUPPORT-MATRIX.md](./implementation/TESTED-SUPPORT-MATRIX.md).

## 7.0 declared-check defaults

AgentInspect 7.0 makes strict validation the default for the declared-check APIs listed in the inventory above. Support levels and peer ranges remain unchanged. See [migration](./TRACE-CONTRACTS.md#migrating-from-6x-to-70).

# AI SDK peer compatibility matrix

Isolated smoke for `@agent-inspect/ai-sdk` against AI SDK major peers.

The matrix packs the public root `agent-inspect` tarball and the candidate adapter. It does not pack private `@agent-inspect/core` as `agent-inspect`. Each required peer must produce exactly one passing result. A blocked, failed, missing, or duplicated required row fails the command.

| Peer | Status | Notes |
| --- | --- | --- |
| `ai@6.0.111` | Required | Lowest AI SDK 6 patch that actually dispatches `experimental_telemetry.integrations` |
| `ai@6.0.210` | Required | Pinned SDK 6 control |
| `ai@6.0.354` | Required | Current tested AI SDK 6 |
| `ai@7.0.0` | Required on Node `>=22` | Lowest AI SDK 7; Node `>=22` is the peer floor |
| `ai@7.1.20` | Required on Node `>=22` | Plan reproduction row |
| `ai@7.1.21` | Required on Node `>=22` | Current tested AI SDK 7 |

Declared peer range: `ai@^6.0.111 || ^7.0.0`.

Root package remains `engines.node: ">=20"`. AI SDK 7's Node `>=22` floor limits that integration row only.

`ai@6.0.0` through `ai@6.0.110` are outside the supported boundary: those patches expose telemetry integration types, but `generateText` / `streamText` do not invoke the integrations.

## Command

```bash
pnpm build
node scripts/ai-sdk-peer-matrix.mjs
```

Optional npm script: `pnpm compat:ai-sdk-matrix`.

The smoke covers packed ESM/CJS loading, type imports, `generateText` and `streamText` with mock models, one tool lifecycle, retries, concurrent integrations, existing application callbacks, metadata-only capture, abort, errors, and shutdown.

## Non-goals

- No provider pricing / cost engine
- No root Node floor bump via Dependabot majors
- No schema 1.1

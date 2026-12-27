# strict-contract-review starter

Keyless two-question example for saved traces. **No API keys. No network.**

The agent answers a refund-policy question, then issues a refund through a local MCP fixture client. Good and wrong-path runs return the same final answer.

| Question | What existing checks can prove | Preview limitation |
| --- | --- | --- |
| 1. Did retrieve happen before the answer? | `steps.orderRelations` on the saved trace | Same final text is not a trajectory pass |
| 2. Did the write use the approved component tag? | MCP order, structured `/componentTag` checks, denied observation | Default `wrapMcpClient` capture keeps only `argumentSummary` |

Until M3 ships a native per-action rule, matching the looked-up component to the write tag across turns is an **application-level comparison** in `prove.mjs`. Do not treat that fixture comparison as a product pass.

## MCP cases

| Variant | Trace file | Expected `check-write.json` exit |
| --- | --- | --- |
| Tag before write | `turn-good.jsonl` | `0` |
| Wrong tag (`valve-b`) | `turn-wrong-tag.jsonl` | `1` |
| Late tag | `turn-late-tag.jsonl` | `1` |
| Omitted argument | `turn-omitted-argument.jsonl` | `1` |
| Denied request | `turn-denied.jsonl` | `1` |
| Preview-only MCP arguments | `turn-preview-only.jsonl` | `1` (structured evidence unavailable) |

Structured argument checks need per-call `{ metadata: { arguments } }`. The default wrapper stays preview-only.

## Saved commands

Failing:

```bash
npx agent-inspect check .agent-inspect/turn-omitted-argument.jsonl --config check-write.json --json
```

Expect exit `1` and `decision.status` `violated`.

Corrected:

```bash
npx agent-inspect check .agent-inspect/turn-good.jsonl --config check-write.json --json
```

Expect exit `0`.

Typo policy (`tools.forbiden`):

```bash
npx agent-inspect check .agent-inspect/turn-good.jsonl --config check-typo.json --json
```

Expect exit `2`.

## Offline report

```bash
node prove.mjs
```

`prove.mjs` writes `report.html` with the first mismatch and source event IDs. Open that file in a browser with the network blocked. The report has skip links, keyboard-focusable landmarks, escaped text, and a stale/unrelated `not_evaluated` binding. It names the failed call without a prompt or raw document.

## Run

### In this monorepo

From the repo root: `pnpm install && pnpm build`, then:

```bash
cd examples/starters/strict-contract-review
node prove.mjs
```

### Copied outside the monorepo (standalone)

Replace workspace dependencies with the published release:

```json
"dependencies": {
  "agent-inspect": "6.32.0",
  "@agent-inspect/mcp": "6.32.0"
}
```

The published 6.32.0 HTML report is the thinner decision page. Skip links, failed-call landmarks, and the stale-binding banner ship in the next 6.32 patch after this starter lands.

Adoption: [docs/TRACE-CONTRACTS.md](../../../docs/TRACE-CONTRACTS.md)

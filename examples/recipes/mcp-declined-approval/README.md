# Recipe: mcp-declined-approval

## What this demonstrates

A Tier-3 MCP tool call gated by a human-in-the-loop (HITL) approval decision is
tested on **both** the declined path and an approved control using the same
fixture execution driver and `wrapMcpClient`.

## Why this matters

An audit log or trace contract alone only reports what the gate recorded. If a
bug bypassed the early return and invoked an untraced driver, the trace could
still look clean and pass the contract.

To prove a declined action never ran, pair trace evidence with execution-side
checks:

- **Declined path:** `isError: true`, failed `mcp:submitPayment:tool-result`
  outcome recorded by `wrapMcpClient`, `driverCalls === 0`, unchanged driver
  state, and zero `driver:submitPayment` steps in the trace.
- **Approved control (same driver):** `isError: false`, `driverCalls === 1`,
  expected state update (`submitted: true`, `lastAmount: 250`), and a recorded
  `driver:submitPayment` step.

## How to run

From the repository root:

```bash
pnpm install
pnpm build
pnpm --filter agent-inspect-recipe-mcp-declined-approval start
```

Or from this directory after installing workspace dependencies:

```bash
cd examples/recipes/mcp-declined-approval
pnpm start
```

## Expected output

```text
MCP declined-approval recipe complete
Declined run: contract=pass isError=true driverCalls=0 stateChanged=false driverSteps=0
Approved control: contract=pass isError=false driverCalls=1 stateChanged=true driverSteps=1
Proof combines wrapMcpClient outcome evidence with execution-side checks.
```

See [expected-output.txt](./expected-output.txt).

## What to look for

- `wrapMcpClient` records a failed `OUTCOME` event (`mcp:submitPayment:tool-result`) when the declined call returns `isError: true`.
- The execution driver counter and state prove no hidden side effect occurred on decline.
- Reusing the same driver on the approved control confirms the checks detect real execution.

## Notes and limitations

- Offline fixture only; no real payment API, network call, or live MCP server.
- In production, pair this pattern with separate execution-layer spans, external boundary logs, or a single-use approval token required by the driver.
- Schema / version ownership: uses workspace `agent-inspect` and `@agent-inspect/mcp` (`inspectRun` writes manual `0.1` JSONL read via `openTrace`; persisted writers remain on schema **1.0**).

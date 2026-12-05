# @agent-inspect/mcp

MCP **client** tool-call tracing for AgentInspect (list/call lifecycle).


**Support level:** Supported — see [SUPPORT-LEVELS.md](https://github.com/rajudandigam/agent-inspect/blob/main/docs/SUPPORT-LEVELS.md).

## When to use

- Your agent uses an MCP client and you need local tool-call steps

## When not to use

- Running an MCP server (use your server stack)
- Gateway/proxy products

## Install

```bash
npm install agent-inspect @agent-inspect/mcp
```

Install matching fixed-group versions (same `agent-inspect` and `@agent-inspect/mcp` release). The MCP package keeps `agent-inspect` external so `wrapMcpClient` shares the application `inspectRun` context. A version mismatch can still produce a second runtime and lose nested MCP steps.

## Example

```ts
import { inspectRun } from "agent-inspect";
import { wrapMcpClient } from "@agent-inspect/mcp";

const traced = wrapMcpClient(mcpClient, { serverName: "tools" });

await inspectRun("my-agent", async () => {
  await traced.listTools?.();
  await traced.callTool({ name: "search", arguments: {} });
});
```

Call wrapped MCP operations **inside** `inspectRun` (or an active inspector run). Outside an active run, `step()` executes without instrumentation.

`wrapMcpClient` returns a Proxy over the original client so prototype methods (`connect`, `close`, `listResources`, …) and private SDK state remain available. Do not discard the original client reference solely to work around missing methods.

## Structured arguments for contract checks

By default each `callTool` step records a bounded `argumentSummary` string, not the arguments themselves. TraceContract tool-argument checks (`tools.arguments`) never parse that string, so they fail closed with "Structured argument evidence unavailable".

To make arguments checkable, pass them in the per-call metadata bag. The bag can be the second argument or, after a result schema, the third:

```ts
await traced.callTool(
  { name: "get_component", arguments: args },
  { metadata: { arguments: args } },
);
```

The step then stores them under `metadata.arguments`, where tool-argument checks read them. This writes the raw values into the trace, so pass only what is safe to keep. The bag is not part of the wrapped client's TypeScript type, which stays the client's own, so typed SDK clients need a cast for it.

## Privacy

- Local JSONL only; no MCP traffic sent to AgentInspect cloud (there is none)

## API

| Export | Purpose |
| ------ | ------- |
| `wrapMcpClient` | Trace list/call tool operations |

## CLI

`npx agent-inspect view` · `search --kind tool`

## Docs

- [Adapters](https://github.com/rajudandigam/agent-inspect/blob/main/docs/ADAPTERS.md)

## Troubleshooting

- **Missing list_tools steps:** Ensure client goes through wrapped instance


## Version

Part of the fixed AgentInspect release line. See the npm badge / package manifest for the current version.

## License

MIT

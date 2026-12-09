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

The return type is an experimental `McpTracedClient<T, Signature>` that keeps `T` and adds typed per-call metadata overloads. No cast is needed for the metadata bag.

## `callTool` signatures (experimental)

Default **`params-schema-options`** matches `@modelcontextprotocol/sdk` 1.x:

```ts
traced.callTool(params, { metadata: { arguments: args } });
traced.callTool(params, undefined, { timeout: 1000, metadata: { arguments: args } });
traced.callTool(params, resultSchema, { signal, metadata: { arguments: args } });
```

For **`@modelcontextprotocol/client` 2.x** (`callTool(params, options?)`), select the arity explicitly — do not infer it from `function.length` or package internals:

```ts
const traced = wrapMcpClient(client, {
  serverName: "tenet-ui-mcp",
  callToolSignature: "params-options",
});

await traced.callTool(params, { metadata: { arguments: args } });
await traced.callTool(params, {
  timeout: 1000,
  signal,
  onprogress,
  metadata: { arguments: args },
});
```

In `params-options` mode the wrapper peels only AgentInspect `metadata` and forwards every remaining native option in **argument two** (including fields such as `toolDefinition` when timeout/signal are absent).

## Structured arguments for contract checks

By default each `callTool` step records a bounded `argumentSummary` string, not the arguments themselves. TraceContract tool-argument checks (`tools.arguments`) never parse that string, so they fail closed with "Structured argument evidence unavailable".

To make arguments checkable, pass them in the per-call metadata bag:

```ts
await traced.callTool(
  { name: "get_component", arguments: args },
  { metadata: { arguments: args } },
);
```

The step then stores them under `metadata.arguments`, where tool-argument checks read them. This writes the raw values into the trace, so pass only what is safe to keep. The default `argumentSummary` can also contain argument values: truncation is not redaction.

## Canonical tool names

Use `get_component` in `tools.required`, `tools.requiredOrder`, `tools.orderRules`, and `tools.arguments[].tool`. The terminal displays the step as `mcp:get_component`, but the wrapper's `metadata.toolName` is `get_component` and takes precedence for contract matching. See [canonical name matching](../../docs/TRACE-CONTRACTS.md#toolsrequiredorder-semantics).

## Tag-before-write task contract

For a task that requires reading `Tag` before writing a file, prefer `orderRules` with `occurrenceMode` (do not confuse with `requiredOrderMode` on the separate `requiredOrder` form):

```ts
defineTraceContract({
  run: { requireCompleted: true },
  tools: {
    arguments: [{
      tool: "get_component",
      path: "/name",
      operator: "equals",
      expected: "Tag",
      occurrence: "any",
    }],
    orderRules: [{
      before: "get_component",
      after: "write_file",
      occurrenceMode: "all-occurrences",
      requireEndpoints: true,
    }],
  },
});
```

This conservative recipe requires at least one recorded lookup that requests `Tag`, and **all** component lookups to finish before **any** write. It also rejects `Tag → write → Badge` and `Badge → write → Tag`. It is unsuitable unchanged for interleaved lookup/write workflows. Recorded calls do not prove successful retrieval or correct use of returned content — keep output audits.

An independent `occurrence: "any"` argument check plus default first-occurrence ordering is weaker: `Badge → write → Tag` can still pass that combination even though the strict task rule fails.

## Privacy

- Local JSONL only; no MCP traffic sent to AgentInspect cloud (there is none)
- Explicit structured arguments are opt-in; summaries are not a redaction guarantee

## API

| Export | Purpose |
| ------ | ------- |
| `wrapMcpClient` | Trace list/call tool operations |
| `McpTracedClient<T, Signature>` (type, experimental) | Original client type with signature-specific metadata overloads |
| `McpCallToolSignature` (type, experimental) | `"params-schema-options"` \| `"params-options"` |

## CLI

`npx agent-inspect view` · `search --kind tool`

## Docs

- [Adapters](https://github.com/rajudandigam/agent-inspect/blob/main/docs/ADAPTERS.md)

## Troubleshooting

- **Missing list_tools steps:** Ensure client goes through wrapped instance
- **V2 timeout/signal dropped:** set `callToolSignature: "params-options"`

## Version

Part of the fixed AgentInspect release line. See the npm badge / package manifest for the current version.

## License

MIT

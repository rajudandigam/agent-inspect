# @agent-inspect/eval

Deterministic local eval rules over AgentInspect traces (no LLM judge by default).


**Support level:** Supported — see [SUPPORT-LEVELS.md](https://github.com/rajudandigam/agent-inspect/blob/main/docs/SUPPORT-LEVELS.md). Network behavior: [NETWORK-BEHAVIOR.md](https://github.com/rajudandigam/agent-inspect/blob/main/docs/NETWORK-BEHAVIOR.md).

## When to use

- CI checks on trace shape, tool usage, completion status
- Custom eval rules alongside `agent-inspect check`

## When not to use

- LLM-as-judge benchmarking platforms
- Hosted eval datasets

## Install

```bash
npm install agent-inspect @agent-inspect/eval
```

## Example

`evalRun` takes `{ checks }`. A library result does not set the shell exit; copy that yourself. `inspectRun` records `step.tool("lookup")` as `tool:lookup`. Use `evalTraceContract(trace, contract)` when you want the shared TraceContract decision instead of an eval rule list.

```ts
import { readdir } from "node:fs/promises";
import path from "node:path";
import { inspectRun, step } from "agent-inspect";
import { checks, evalRun } from "@agent-inspect/eval";

const traceDir = process.env.AGENT_INSPECT_TRACE_DIR ?? ".agent-inspect";
await inspectRun("lookup-agent", async () => {
  await step.tool("lookup", async () => ({ id: "doc-1" }));
  return "ok";
}, { silent: true, traceDir });

const traceFile = (await readdir(traceDir)).find((name) => name.endsWith(".jsonl"));
const result = await evalRun(path.join(traceDir, traceFile ?? ""), {
  checks: [checks.requireSuccess(), checks.requiredTools(["tool:lookup"])],
});
console.log(result.summary);
if (!result.ok) process.exitCode = 1;
```

Runnable copies: [packages/eval/examples/readme-example.mjs](https://github.com/rajudandigam/agent-inspect/blob/main/packages/eval/examples/readme-example.mjs). Omit the lookup (`--missing-lookup`) and expect `eval.requiredTools` with exit `1`. `{ rules: [...] }` is rejected with `AI_EVAL_INVALID_ARGUMENTS`. Use `{ checks }`.

Omit `checks` to run the default `requireSuccess()` rule. Pass `checks: []` for a deliberate zero-check pass. Each supplied `checks` entry must be a rule object with a non-empty string `id` and a callable `evaluate`. A hole, `null`, or otherwise malformed entry returns one indexed `AI_EVAL_INVALID_ARGUMENTS` result with `ok: false`, `status: "error"`, no findings, and zero passes. That validation runs before the trace is read and before any rule executes. The diagnostic names the compact index or field, such as `checks[1].id`, and does not echo supplied IDs, values, or trace content.

`checks.requiredTools(["tool:lookup"])` compares the raw event name. `evalTraceContract` with `{ tools: { required: ["lookup"] } }` compares the logical tool name. A literal logical name `tool:lookup` is recorded as the raw name `tool:tool:lookup`.

## Privacy

- Reads local files only
- No network

## API

| Export | Purpose |
| ------ | ------- |
| `evalRun` | Run rules on a trace |
| `checks` | Built-in check helpers |

## CLI

`npx agent-inspect eval` · `check`

## Docs

- [CI starter](https://github.com/rajudandigam/agent-inspect/tree/main/examples/starters/ci-eval-redact)

## Troubleshooting

- **AI_EVAL_TRACE_UNREADABLE:** Path or format wrong — use `.jsonl` persisted traces
- **Rule failures:** See `result.findings` for evidence paths


## Version

Part of the fixed AgentInspect release line. See the npm badge / package manifest for the current version.

## License

MIT

# @agent-inspect/circuit

Deterministic analyzers for loops, retries, stalls, and timeouts in traces.


**Support level:** Supported — see [SUPPORT-LEVELS.md](https://github.com/rajudandigam/agent-inspect/blob/main/docs/SUPPORT-LEVELS.md).

## When to use

- Detect agent loops or excessive retries locally
- Complement CLI `--detect-stalls` / check rules

## When not to use

- Live circuit breaking in production traffic (this analyzes traces)
- Remote APM

## Install

```bash
npm install @agent-inspect/circuit
```

## Example

```ts
import { runCircuits } from "@agent-inspect/circuit";

const events = [1, 2, 3].map((index) => ({
  eventId: `lookup-${index}`,
  name: "tool:lookup",
  kind: "tool",
  attributes: { toolName: "lookup" },
}));

const result = runCircuits(events, {
  rules: ["circuit.same-tool-repetition"],
  sameToolRepetition: { maxRepeats: 3 },
});
if (!result.ok) process.exitCode = 1;
```

The rule opens only when the count is **greater** than `maxRepeats`. Three lookups stay closed; four (`--over-threshold`) open `circuit.same-tool-repetition`. Runnable copies: [packages/circuit/examples/readme-example.mjs](https://github.com/rajudandigam/agent-inspect/blob/main/packages/circuit/examples/readme-example.mjs).

## Privacy

- Local analysis only

## API

Circuit/loop analysis helpers (see package exports).

## CLI

`npx agent-inspect check --detect-stalls`

## Docs

- [Performance](https://github.com/rajudandigam/agent-inspect/blob/main/docs/PERFORMANCE.md)


## Version

Part of the fixed AgentInspect release line. See the npm badge / package manifest for the current version.

## License

MIT

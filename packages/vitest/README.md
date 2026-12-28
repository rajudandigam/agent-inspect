# @agent-inspect/vitest

Vitest reporter for local AgentInspect failure artifacts, plus **experimental** TraceContract matchers.


**Support level:** Supported (reporter) · Experimental (matchers) — see [SUPPORT-LEVELS.md](https://github.com/rajudandigam/agent-inspect/blob/main/docs/SUPPORT-LEVELS.md).

## When to use

- Vitest suites that run instrumented agents
- PR artifacts on failure without changing assertion libraries
- Experimental trajectory assertions via `toPassTraceContract` / `toHaveRequiredTool`

## When not to use

- Jest (use `@agent-inspect/jest`)
- Tests without AgentInspect traces

## Install

```bash
npm install agent-inspect @agent-inspect/vitest vitest
```

**Peer:** `vitest@^2.1.0 || ^3.2.6 || ^4.1.12 || ^5.1.2`. Qualified rows: `2.1.9`, `3.2.6`, `3.2.7`, `4.1.12`, and `5.1.2`. Vitest 5 requires Node `>=22.12`. Vitest 4 currently installs with npm 11; npm 10.9.8 can crash while resolving Vitest 4 optional browser peers. The monorepo test runner stays on Vitest 3.2.x.

## Reporter example

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";
import { createAgentInspectVitestReporter } from "@agent-inspect/vitest";

export default defineConfig({
  test: {
    reporters: [
      "default",
      createAgentInspectVitestReporter({
        artifactDir: ".agent-inspect/vitest-artifacts",
        resolveTrace: (test) => {
          const name = typeof test === "object" && test !== null && "name" in test
            ? String(test.name)
            : "";
          return name === "missing lookup"
            ? { runId: "run-lookup", tracePath: ".agent-inspect/run.jsonl" }
            : undefined;
        },
      }),
    ],
  },
});
```

The reporter associates traces only through `resolveTrace` or explicit task metadata. A failing test named `missing lookup` owns that artifact.

## Experimental matchers

```ts
import { expect } from "vitest";
import { agentInspectVitestMatchers } from "@agent-inspect/vitest";

expect.extend(agentInspectVitestMatchers);

expect({ read }).toPassTraceContract(contract);
expect({ read }).toHaveRequiredTool("lookup");
```

Runnable copies: [packages/vitest/examples/readme-example.mjs](https://github.com/rajudandigam/agent-inspect/blob/main/packages/vitest/examples/readme-example.mjs).

There is no `expectTrace(...).toSatisfyTraceContract` helper — use the matchers above.

## Privacy

- Writes traces locally on failure only (by default)
- No default upload to AgentInspect

## API

- `createAgentInspectVitestReporter` — named reporter factory
- `agentInspectVitestMatchers` — Experimental

## CLI

After failure: `npx agent-inspect report <run-id>`

## Limitations

- Matchers are **Experimental** and may evolve in minors
- Prefer CLI / TraceContract APIs for deep CI gates when matchers are insufficient

## Docs

- [CI artifacts](https://github.com/rajudandigam/agent-inspect/blob/main/docs/CI-ARTIFACTS.md)
- [TRACE-CONTRACTS.md](https://github.com/rajudandigam/agent-inspect/blob/main/docs/TRACE-CONTRACTS.md)
- [TRACE-FACTS.md](https://github.com/rajudandigam/agent-inspect/blob/main/docs/TRACE-FACTS.md)

## Troubleshooting

- **No artifact:** Ensure `resolveTrace` returns the failing test's local trace path and `artifactDir` is writable
- **Original errors preserved:** Reporter does not swallow Vitest failures

## Version

Part of the fixed AgentInspect release line. See the npm badge / package manifest for the current version.

## License

MIT

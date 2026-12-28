# Recipe: webmcp-refusal-replay

Offline replay that checks whether a second WebMCP tool ran after the first tool refused an action. For capturing native browser operations, see [webmcp-native-evidence](../webmcp-native-evidence/).

## What this demonstrates

A smoke command can exit 1 because the first tool refused an action, while the application still behaved correctly by stopping. A smoke command can also exit 0 even though the second tool ran when it should not have.

## How to run

From the repository root:

```bash
pnpm install
pnpm build
pnpm --filter agent-inspect-recipe-webmcp-refusal-replay start
```

The full replay checks 14 cases and exits 0 only when every case produces its expected verdict. To run one case, change to this directory:

```bash
cd examples/recipes/webmcp-refusal-replay
pnpm start candidate-refused
pnpm start baseline-refused
pnpm start missing-next-counter
```

A single case exits with the AgentInspect gate result.

## Expected output

Passing run: the first tool refused, and the second tool did not run.

```text
candidate-refused: smoke exit 1; handler passed; next passed; gate exit 0
```

Counterexample: the smoke command passed, but the second tool ran after the refusal.

```text
baseline-refused: smoke exit 0; handler passed; next failed; gate exit 1
  site.expected_next_step: failed; expected 0, observed 1
```

Missing evidence: the continuation counter was omitted, and an unrelated passing observation does not replace it.

```text
missing-next-counter: smoke exit 1; handler passed; next missing; gate exit 1
  site.expected_next_step: missing; required counter was not recorded
```

See [expected-output.txt](./expected-output.txt) for all cases.

## Fixture contract

| Scenario     | First response                                   | Expected search handler calls | Expected next calls |
| ------------ | ------------------------------------------------ | ----------------------------: | ------------------: |
| `success`    | Valid results                                    |                             1 |                   1 |
| `refused`    | Structured `USER_ACTION_REQUIRED`                |                             1 |                   0 |
| `unexpected` | Structured `INTERNAL` after an exception         |                             1 |                   0 |
| `invalid`    | Structured `INVALID_ARGUMENT` before the handler |                             0 |                   0 |
| `message`    | Plain string error                               |                             1 |                   0 |
| `mixed`      | Results plus an optional error detail            |                             1 |                   1 |

Each recorded run gets its own trace. The recipe compares the recorded counters with this contract and writes `site.search_handler_count` and `site.expected_next_step`. The CLI gate requires both observations, and every case runs with the two `--require-observation` flags in both orders. An omitted or invalid counter produces no observation and fails the gate.

## Notes and limitations

- [recorded-counts.json](./recorded-counts.json) contains counts from synthetic local browser runs on December 27, 2026. Its provenance section lists the browser and source revisions. The two missing-counter controls are derived from `candidate-refused`.
- The observations are derived after the fact. The replay does not reconstruct the original tool calls or create `TOOL` spans.
- The default replay is offline and writes traces only to temporary directories, which it removes. Live browser capture is optional and is documented in the native evidence recipe.
- Tested with AgentInspect 6.34.0 at commit `eb0d47bc` on Node 24.
- Version ownership: this recipe uses the workspace version of `agent-inspect`.

Run the focused test from the repository root:

```bash
pnpm exec vitest run packages/core/test/recipes/webmcp-refusal-replay.test.ts
```

## Reviewer checklist

- Confirm that the expected counts come only from the declared fixture contract.
- Change a recorded counter locally and confirm that the corresponding observation fails.
- Confirm that both missing-counter controls fail even with an unrelated passing observation.
- Confirm that each trace contains only its own run and no reconstructed `TOOL` spans.

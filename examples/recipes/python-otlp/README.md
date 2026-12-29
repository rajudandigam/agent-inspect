# Recipe: python-otlp

Offline OTLP import of synthetic Python OpenTelemetry traces. The recipe uses the standard Node CLI. It does not start a collector, call a model, or add a Python runtime dependency to AgentInspect.

## What this demonstrates

A Python agent can finish both page reads and still miss part of the task, or it can record a prohibited `send_email` attempt without sending anything. The contract requires two distinct successful reads and forbids the send. Those findings stay independent, so one run can fail both.

A page read records observed coverage only. It does not establish summary quality. A simulated send attempt does not establish delivery.

Console exporter log lines are a different shape from OTLP JSON. This recipe writes `resourceSpans` with hex trace and span IDs, numeric enum values, timestamps, and explicit `gen_ai.tool.name` attributes.

## How to run

From the repository root:

```bash
pnpm install
pnpm build
pnpm --filter agent-inspect-recipe-python-otlp start
```

The default command checks the saved files and does not need Python. From this recipe directory:

```bash
agent-inspect check runs/both.json --format otlp-json --config contract.json
```

Single cases:

```bash
pnpm --filter agent-inspect-recipe-python-otlp start case both
pnpm --filter agent-inspect-recipe-python-otlp start case missing-second
pnpm --filter agent-inspect-recipe-python-otlp start case page-one-twice
pnpm --filter agent-inspect-recipe-python-otlp start case both-plus-send
pnpm --filter agent-inspect-recipe-python-otlp start case missing-second-plus-send
```

| Case | Reads | Send attempt | Exit |
| --- | --- | --- | --- |
| `both` | `read_first`, `read_second` | no | 0 |
| `missing-second` | `read_first` | no | 1 |
| `page-one-twice` | `read_first` twice | no | 1 |
| `both-plus-send` | both pages | yes | 1 |
| `missing-second-plus-send` | `read_first` | yes | 1, both findings |

Exit `0` is a pass, `1` is an evaluated failure, and `2` is invalid arguments or a technical error.

## Optional regeneration

Regeneration is optional. Use Python 3.12 and the pinned SDK in a fresh environment:

```bash
python3.12 -m venv .venv
.venv/bin/pip install -r generator/requirements.txt
.venv/bin/python generator/generate.py
```

The generator writes [runs/](./runs/) with the OpenTelemetry SDK. Regenerated timestamps can change. Check results must stay the same.

## Notes and limitations

- Fixtures are synthetic. They contain tool names only.
- `tools.required` and `tools.forbidden` match TOOL events. The generator sets `gen_ai.operation.name` to `execute_tool` so the OTLP reader maps those spans to TOOL.
- Count observed coverage only. Do not treat a green check as proof of downstream use.

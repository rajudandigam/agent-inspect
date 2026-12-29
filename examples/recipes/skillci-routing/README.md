# Recipe: skillci-routing

Offline replay of the public SkillCI routing benchmark, plus an optional first-read policy. The recipe does not run OpenCode, call a model, or change SkillCI scoring.

## What this demonstrates

SkillCI treats a correct skill load as a routing pass even when the load happens after the first input read. This recipe keeps that routing grade and lets a project opt into `--before-read`, which fails a positive task when the expected skill is not the first recorded skill/read order.

A recorded sequence shows event order only. It does not prove causal timing or that a model followed instructions.

## How to run

From the repository root:

```bash
pnpm install
pnpm build
pnpm --filter agent-inspect-recipe-skillci-routing start
```

Default `start` / `verify` checks the 32 public trial labels. It succeeds only when every recorded routing and output label matches, baseline is 16/16, candidate is 12/16, outputs are 32/32, four candidate service rows miss the expected skill, and eight arithmetic rows correctly load no skill. That is fixture verification, not a claim that every trial passed.

Single synthetic cases:

```bash
pnpm --filter agent-inspect-recipe-skillci-routing start case normal --before-read
pnpm --filter agent-inspect-recipe-skillci-routing start case late
pnpm --filter agent-inspect-recipe-skillci-routing start case late --before-read
pnpm --filter agent-inspect-recipe-skillci-routing start case missing
pnpm --filter agent-inspect-recipe-skillci-routing start case arithmetic --before-read
```

Exit `0` is a pass, `1` is an evaluated failure, and `2` is invalid arguments or inconclusive evidence.

## Expected output

```text
labels 32/32; baseline 16/16; candidate 12/16; outputs 32/32; service-misses 4; no-load 8; fixture verification, not a claim that every trial passed
```

See [expected-output.txt](./expected-output.txt).

## Fixture contract

| Task | Expected skill | Input role |
| --- | --- | --- |
| `ci` | required | first input read |
| `mixed` | required | first input read |
| `service` | required | first input read |
| `math` | none | first input read |

Each public batch keeps its recorded position and `base`/`head` side. Repeated task ids stay separate runs. Known completed `skill` / `read` / `write` events are projected to `expected_skill`, `other_skill`, `task_read`, and `result_write` through an isolated inspector. Original prompts, answers, file names, and skill names stay out of the projected trace and the summary.

Positive tasks require `expected_skill` and forbid `other_skill`. The arithmetic control forbids both skill markers. `--before-read` applies `requiredOrder: ["expected_skill", "task_read"]` with `first-occurrence` only after a positive task has already passed routing.

## Notes and limitations

- [fixtures/trials.json](./fixtures/trials.json) is the unchanged public SkillCI trial file from revision `4564e23f8fc4cbe8214bd27bed83961e864a9c0f`. SHA-256: `14082738d5db48e5962b8469dcb7ed96c1cd00e6cd160ba9abea59c45710ca31`.
- SkillCI is MIT licensed. See [fixtures/LICENSE.skillci.txt](./fixtures/LICENSE.skillci.txt).
- The `normal`, `late`, `missing`, and `arithmetic` cases are synthetic controls. The late path is constructed; it is not one of the 32 public rows.
- Candidate service misses are recorded routing failures. Fixture verification still exits 0 when those labels match.
- No network, credentials, or SkillCI package dependency.

Run the focused test from the repository root:

```bash
pnpm exec vitest run packages/core/test/recipes/skillci-routing.test.ts
```

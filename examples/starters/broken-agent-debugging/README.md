# broken-agent-debugging starter

Canonical keyless **Debug / Prevent / Share** showcase. Three synthetic variants, no API keys, no network.

**Positioning:** Observability collects, searches, and monitors traces. AgentInspect lets a local TypeScript test or CI job fail when the agent takes an unacceptable path, then packages bounded reviewable evidence.

| Variant | Run id | What it shows |
| --- | --- | --- |
| `good` | `demo-good` | plan → retrieve_policy → rank → generate → observed outcome passes |
| `regression` | `demo-regression` | **same final answer**, but generate-before-retrieve, forbidden `search_docs`, observed outcome fails. Duplicate `retrieve_policy` alone is allowed under the order contract (see S06). |
| `pii` | `demo-pii` | synthetic demo PII with `redact: false`; `verify-safe` reports source risk |

Inbound scripts `pnpm start` / `pnpm run fixed` still work: start is the regression, fixed is the good path.

## Same output, wrong path

Both good and regression return:

```text
Per policy P-204: refunds are available within 30 days of purchase.
```

Prove divergence with shipped TraceContract APIs (`generate_answer` is an LLM step — it is not placed in `tools.requiredOrder`):

```bash
node prove-same-output-wrong-path.mjs
```

Expect (S01–S06 from `prove-same-output-wrong-path.mjs`):

```text
Final output equal: yes
demo-good: PASS
demo-regression: FAIL
Failed invariants:
- ...
S01 retrieve-then-answer: pass
S02 reversed-order: fail contract.step.orderRelation.0
S03 missing-endpoint: non-pass
S04 forbidden-search-docs: fail
S05 same-answer-different-path: pass
S06 repeated-retrieve: pass
S07 skipped-retrieve: fail
```

S06 passes on purpose: a second `retrieve_policy` after the first is still retrieve-before-answer. Duplicate retrieval is **not** the wrong path by itself; the regression fails on generate-before-retrieve, forbidden `search_docs`, and the recorded failed outcome.

S07 is a separate skipped-retrieval control: the same final answer with no `retrieve_policy` call fails `tool.usage`. It is not the repeated-retrieval case.

The in-repo `package.json` keeps `"agent-inspect": "workspace:*"`. The `6.31.58` pin below is only for a copied standalone install.

## Run

### In this monorepo

Keep `package.json` as published in-repo (`"agent-inspect": "workspace:*"`). From the repo root:

```bash
pnpm install
pnpm build
cd examples/starters/broken-agent-debugging
```

### Copied outside the monorepo (standalone)

`workspace:*` only resolves inside this pnpm workspace. After copying this folder elsewhere:

1. Edit `package.json` and replace the dependency with the published release:

```json
"dependencies": {
  "agent-inspect": "6.31.58"
}
```

2. Install from that copy (do not keep `node_modules` from the monorepo):

```bash
npm install
```

Equivalent one-liner if you prefer not to hand-edit first:

```bash
npm install agent-inspect@6.31.58
```

(`npm install agent-inspect@6.31.58` installs that release and rewrites the dependency, typically to `^6.31.58`.)

### Demo

From this directory (after either install path above):

```bash
node demo-agent.mjs good
npx agent-inspect list --dir .agent-inspect
```

The printed run id is stable (`demo-good`). Then:

### Debug

```bash
npx agent-inspect view demo-good --dir .agent-inspect --summary
npx agent-inspect report demo-good --dir .agent-inspect
npx agent-inspect explain demo-good --dir .agent-inspect
```

### Prevent

```bash
npx agent-inspect check demo-good --dir .agent-inspect \
  --preset trajectory \
  --required-tool retrieve_policy \
  --fail-on-observation failed
```

Expect exit `0`. The regression variant exits `1` with `tool.usage` and `outcome.status` findings:

```bash
node demo-agent.mjs regression
npx agent-inspect check demo-regression --dir .agent-inspect \
  --preset trajectory \
  --required-tool retrieve_policy \
  --forbidden-tool search_docs \
  --fail-on-observation failed
```

### Share

```bash
npx agent-inspect verify-safe demo-good --dir .agent-inspect
npx agent-inspect bundle demo-good --dir .agent-inspect --profile share --out ./evidence
npx agent-inspect bundle verify ./evidence
```

PII walkthrough (synthetic values only):

```bash
node demo-agent.mjs pii
npx agent-inspect verify-safe demo-pii --dir .agent-inspect-pii
npx agent-inspect redact demo-pii --dir .agent-inspect-pii --profile share -o demo-pii.safe.jsonl
```

`verify-safe` can report `SAFE`, `SAFE WITH WARNINGS`, `UNSAFE`, or `UNKNOWN`. Redact writes a derived copy and does not mutate the source. Share-checked is not compliance certification.

Adoption: [docs/FIRST-TRACE-IN-5-MINUTES.md](../../../docs/FIRST-TRACE-IN-5-MINUTES.md)

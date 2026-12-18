# Exports

AgentInspect exports are **local-only**: they produce strings or files on disk. Nothing uploads to a vendor, collector, or hosted dashboard.

Use exports to share run summaries in PRs, postmortems, or internal threads — **after reviewing** the output. See [SAFE-TRACE-SHARING.md](./SAFE-TRACE-SHARING.md).

## CLI

```bash
agent-inspect export <run-id> --format <markdown|html|openinference|otlp-json> [options]
```

Full flags: [CLI.md](./CLI.md) §6.6.

## Formats

| Format | Purpose |
| ------ | ------- |
| `markdown` | Human-readable tree for PRs, issues, docs |
| `html` | Standalone HTML snapshot for local viewing |
| `openinference` | OpenInference-compatible JSON (compatibility-oriented) |
| `otlp-json` | OTLP JSON shape (experimental; validate per backend) |

All formats are **compatibility-oriented** for local inspection and handoff — not guaranteed to match every vendor schema version.

### Markdown export

![Export a run to Markdown locally](assets/demos/markdown-export.gif)

```bash
agent-inspect export minimal-success --dir fixtures/traces --format markdown
```

### HTML, OpenInference, OTLP

- **HTML:** export writes a local file; a rendered-report visual is pending re-record ([RECORDING.md](./assets/demos/RECORDING.md)). Use `agent-inspect export <run-id> --format html -o report.html` and open the file locally.
- **OpenInference / OTLP JSON:** compatibility-oriented shapes for local handoff — validate with `--validate` before sharing. No dedicated GIF; see format tables below.

### Fixture-backed export evidence

The canonical OpenInference export of a persisted schema **1.0** trace is committed at
[`fixtures/standards/openinference-export-golden.json`](../fixtures/standards/openinference-export-golden.json)
(generated from `fixtures/traces-v1.0/manual-basic.jsonl`; regeneration is asserted byte-stable in
`packages/core/test/exporters/openinference-export-golden.test.ts`). Nanosecond timestamps are decimal strings,
matching the import fixtures and the OTLP exporter.

## Cache counts in OTLP JSON

The `local` and `share` profiles read explicit counts from the step's `metadata.tokens`. No `--include-attributes` flag is needed. The CLI and `exportRunTree` already redact the input and output fields under `strict`. That profile also omits the cache breakdown.

| Source | OTLP span attribute |
| --- | --- |
| `cached` | `gen_ai.usage.cache_read.input_tokens` |
| `cacheWrite` | `gen_ai.usage.cache_write.input_tokens` |

Each count must be a nonnegative safe integer. An explicit zero becomes `intValue: "0"`. Missing or invalid counts are omitted independently. The exporter leaves the supplied input and output counts unchanged. For example, of 11 input tokens, 3 may be read from the cache and 2 written to it. With 4 output tokens the total is 15. The unit is tokens for both fields. The exporter emits no separate total.

These fields describe supplied usage. Check how your provider counts cached input before comparing traces. See the [standards references](./STANDARDS.md#otlp-json-experimental) and [reader limitations](./STANDARDS-GRADUATION.md#known-loss-stated-up-front).

## Common options

| Flag | Notes |
| ---- | ----- |
| `--dir <path>` | Trace directory (default from `AGENT_INSPECT_TRACE_DIR` or `.agent-inspect`) |
| `-o, --output <path>` | Write to file instead of stdout |
| `--json` | JSON wrapper output (includes content when not writing to file) |
| `--validate` | Validate exported payload shape before writing |
| `--include-attributes` | Include bounded attributes — **review before sharing** |
| `--no-metadata` | Omit summary/metadata sections |
| `--no-errors` | Omit error sections |
| `--redaction-profile <local\|share\|strict>` | Key-based redaction on the **export copy** (v1.3.0+) |

## Redaction profiles (share-safe exports)

Profiles apply to the **exported copy** only. Original JSONL traces on disk are **not mutated**.

| Profile | Typical use |
| ------- | ------------- |
| `local` | Default — same key-based defaults as trace writing |
| `share` | PRs, GitHub issues, internal Slack/email threads |
| `strict` | External or public sharing — also redacts prompt/output/message-like keys |

```bash
npx agent-inspect export <run-id> --format markdown --redaction-profile share
npx agent-inspect export <run-id> --format html --redaction-profile strict
npx agent-inspect export <run-id> --format openinference --redaction-profile share --validate
```

Redaction profiles are **key-based safeguards**, not compliance-grade PII detection. Always review exports manually.

## Programmatic API

Experimental helpers (local-only):

- `exportRunTree`, `redactRunTreeForExport`
- `exportMarkdown`, `exportHtml`, `exportOpenInference`, `exportOtlpJson`
- `validateExport`, `validateExportContent`

Import these from `agent-inspect/exporters`. See [API.md](./API.md) §7.

## What not to share

Even with `--redaction-profile strict`, review exports for:

- API keys, tokens, cookies, session IDs
- Customer IDs, emails, phone numbers, internal hostnames
- Full prompts, completions, tool I/O (especially with `--include-attributes`)
- File paths that expose usernames or internal project names

Prefer the smallest useful artifact — a summary or synthetic reproduction beats a full production trace.

## Related docs

- [STANDARDS-GRADUATION.md](./STANDARDS-GRADUATION.md) — export → review → optional import path
- [CLI.md](./CLI.md) — `export` command reference
- [SCHEMA.md](./SCHEMA.md) — trace event model and redaction notes
- [SAFE-TRACE-SHARING.md](./SAFE-TRACE-SHARING.md) — checklist before posting
- [API.md](./API.md) — `ExportOptions`, experimental export APIs
- [LIMITATIONS.md](./LIMITATIONS.md) — compatibility and boundary notes

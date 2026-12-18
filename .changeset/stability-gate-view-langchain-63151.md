---
"agent-inspect": patch
---

Stability fixes for CLI `gate`, `view`, and LangChain 1.x capture (`6.31.51`):

- **CLI `gate` repeated flags:** Retain all repeated `--forbid-tool` and `--require-observation` option occurrences (including mixed CSV and repeated flags) instead of overwriting earlier values.
- **Per-run `gate` threshold aggregation:** Evaluate `maxErrorRate`, `maxP95DurationMs`, `forbidTools`, `requireObservations`, and `runCount` per internal `(filePath, runId)` run across v0.1 and v0.2 traces while reading each unique file once, surfacing genuine read errors, deduplicating repeated handles, preserving `--dir` precedence over suite `tracesDir`, and keeping evidence source attribution scoped accurately.
- **Truthful `view` status for abandoned runs:** Stop fabricating `run_completed` / `step_completed` `"success"` rows when persisted v0.2 rows have `status: "unknown"` (raw v0.1 `view --json` omits `run_completed` rather than manufacturing `"success"`). Read the final matching `RUN` row in `extractMetadata` so explicit terminal `unknown` is preserved over step errors (while keeping step-error status for open runs), and consistently surface `status: "unknown"` plus allow-listed lifecycle reasons (`abandoned-close`, `abandoned-overlap`) across `view`, `--errors-only`, `--summary`, and `--metadata`.
- **LangChain 1.x usage and model name (#592):** Ship the already-merged fix reading token usage and model name from LangChain 1.x chat models.

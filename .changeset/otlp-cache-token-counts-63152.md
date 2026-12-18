---
"agent-inspect": patch
---

Preserve explicit cache read and write token counts in experimental OTLP JSON exports (`6.31.52`):

- **OTLP JSON exporter:** Map own nonnegative safe-integer `metadata.tokens.cached` to `gen_ai.usage.cache_read.input_tokens` and `metadata.tokens.cacheWrite` to `gen_ai.usage.cache_write.input_tokens` independently on `local` and `share` profiles (including explicit zero as `intValue: "0"`, without requiring `--include-attributes`). Omit missing, invalid, negative, fractional, non-finite, unsafe, non-numeric, or inherited values, and suppress both keys under `strict` redaction. Never alter supplied `input`/`output` counts or invent totals.
- **SemConv inventory:** Keep base pin `1.36.0` in `OTEL_GEN_AI_SEMCONV_PIN`, add `gen_ai.usage.cache_read.input_tokens` and `gen_ai.usage.cache_write.input_tokens`, and list already-emitted `gen_ai.response.model` and `gen_ai.provider.name` (referencing `open-telemetry/semantic-conventions-genai` v0.1.0).
- **Documentation & tests:** Document profile behavior, nonnegative safe-integer rules, OTel GenAI v0.1.0 provenance, and the OTLP reader re-import limitation across `docs/API.md`, `docs/CLI.md`, `docs/EXPORTS.md`, `docs/STANDARDS.md`, and `docs/STANDARDS-GRADUATION.md`, with regression and declared-vs-emitted inventory tests.

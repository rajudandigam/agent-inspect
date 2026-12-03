---
"agent-inspect": patch
---

Bind suite and directory-gate assertions to the selected internal run ID, and make gate thresholds prefer an explicit `--dir` then the suite's configured traces directory (with `ok: false` on threshold read errors).

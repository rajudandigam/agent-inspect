---
"agent-inspect": major
"@agent-inspect/langchain": major
"@agent-inspect/tui": major
"@agent-inspect/ai-sdk": major
"@agent-inspect/openai-agents": major
"@agent-inspect/redact": major
"@agent-inspect/guardrails": major
"@agent-inspect/circuit": major
"@agent-inspect/eval": major
"@agent-inspect/vitest": major
"@agent-inspect/jest": major
"@agent-inspect/mcp": major
"@agent-inspect/viewer": major
"@agent-inspect/mcp-server": major
"@agent-inspect/adapter-sdk": major
"@agent-inspect/harness": major
"@agent-inspect/index-sqlite": major
"@agent-inspect/studio": major
---

Make strict validation the default for declared TraceContract checks, including evaluation and Vitest/Jest matchers. Unknown keys, malformed rules, and empty policies now fail before evaluation. Use `{ strict: false }` as a temporary migration fallback. Trace schemas, readers, writers, and CLI behavior remain compatible.

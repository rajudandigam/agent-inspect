---
"agent-inspect": minor
"@agent-inspect/langchain": minor
"@agent-inspect/tui": minor
"@agent-inspect/ai-sdk": minor
"@agent-inspect/openai-agents": minor
"@agent-inspect/redact": minor
"@agent-inspect/guardrails": minor
"@agent-inspect/circuit": minor
"@agent-inspect/eval": minor
"@agent-inspect/vitest": minor
"@agent-inspect/jest": minor
"@agent-inspect/mcp": minor
"@agent-inspect/viewer": minor
"@agent-inspect/mcp-server": minor
"@agent-inspect/adapter-sdk": minor
"@agent-inspect/harness": minor
"@agent-inspect/index-sqlite": minor
"@agent-inspect/studio": minor
---

Add AI SDK 7 and Vitest 4 and 5 support, with packed compatibility matrices for both integrations. The Vitest reporter records test file and retry attempt identity.

The AI SDK adapter now requires `ai@^6.0.111 || ^7.0.0`. AI SDK 6.0.0 through 6.0.110 do not dispatch telemetry integrations. The root package continues to support Node >=20.

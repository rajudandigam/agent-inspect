---
"agent-inspect": patch
"@agent-inspect/adapter-sdk": patch
"@agent-inspect/ai-sdk": patch
"@agent-inspect/circuit": patch
"@agent-inspect/eval": patch
"@agent-inspect/guardrails": patch
"@agent-inspect/harness": patch
"@agent-inspect/index-sqlite": patch
"@agent-inspect/jest": patch
"@agent-inspect/langchain": patch
"@agent-inspect/mcp": patch
"@agent-inspect/mcp-server": patch
"@agent-inspect/openai-agents": patch
"@agent-inspect/redact": patch
"@agent-inspect/studio": patch
"@agent-inspect/tui": patch
"@agent-inspect/viewer": patch
"@agent-inspect/vitest": patch
---

Ship 7.0.1 stabilization: reject dropped CLI contract flags and ignored evalRun rules, record AI SDK error finishes and OpenAI Responses usage, close unfinished OpenAI Agents work as unknown, show failed observed outcomes in the CLI, require named retrieval observations, keep disabled tracing quiet, record the default nested lookup tool, characterize adapter recovery, and add the offline SkillCI routing recipe.

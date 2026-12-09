---
"@agent-inspect/mcp": patch
"agent-inspect": patch
---

Add experimental `callToolSignature: "params-options"` so V2 MCP clients keep timeout, signal, onprogress, and other native options in argument two; export `McpTracedClient` typing for metadata bags without casts.

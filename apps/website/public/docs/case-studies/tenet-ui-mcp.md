---
description: "Apurv Khare used AgentInspect to see which Tenet UI component Claude looked up before writing a status pill that passed the original code audit."
---
# The audit passed. The agent never looked up Tag.

*By Raju Dandigam, AgentInspect maintainer*

I asked Apurv Khare whether tracing an AI agent’s tool calls could catch a mistake a code audit missed. He tried it on his open-source design system, [Tenet UI](https://github.com/apurvkhare/tenet-ui) 0.5.0. For a green “Published” pill in React, Tenet recommends `<Tag variant="success">`.

Apurv ran the comparison twice. Each time, he gave Claude a file writer in one run and added design system lookups from [tenet-ui-mcp](https://github.com/apurvkhare/tenet-ui-mcp) in the other. He used [AgentInspect](https://github.com/rajudandigam/agent-inspect) to record tool calls and ran Tenet’s `audit_code` separately on each file.

Without the lookup tools, Claude used hard-coded colors. The audit flagged 11 errors. With the tools, Claude restyled a `Badge` in one round and built a `span` with Tenet tokens in the other. Both of those files passed the original audit.

## Three component lookups, all for Badge

Apurv used AgentInspect to ask two questions. Did Claude look up a component before writing the file? Did it ever ask for `Tag`? I ran both checks on his saved trace from the second round and tested the same file with both versions of the audit.

| Check | Result | What the check showed |
| --- | --- | --- |
| Original code audit | Pass | One warning and no errors. |
| Component lookup before writing | Pass | Claude requested `Badge` three times. |
| At least one lookup for `Tag` | Fail | No `get_component` call requested `Tag`. |
| Updated audit of the same file | Fail | `contract/hand-built-component` flagged the `span`. |

## What changed in both projects

The trace showed Claude searching for “pill badge status.” Tenet could count “badge” four times when scoring a match. That put `Badge` first, and its description pointed to the deprecated `Label`. Apurv [corrected the `Badge` guidance](https://github.com/apurvkhare/tenet-ui/pull/1) to point to `Tag`. That change was merged after Tenet UI 0.5.0 and was awaiting the next release when Apurv reviewed this case study. The MCP server picks up the new guidance after it ingests that release.

Apurv also [updated search and the audit](https://github.com/apurvkhare/tenet-ui-mcp/pull/1). The same query now ranks `Tag` first, and the audit catches both earlier outputs.

Apurv [reported a gap](https://github.com/rajudandigam/agent-inspect/issues/577) in the AgentInspect docs. His rule needed the component name as a structured value. The MCP wrapper records only an argument summary by default. He [added documentation and three tests](https://github.com/rajudandigam/agent-inspect/pull/578) showing how to record the name via `metadata.arguments`. With [my follow-up](https://github.com/rajudandigam/agent-inspect/pull/583) in `@agent-inspect/mcp` 6.31.49 and `callToolSignature: "params-options"`, his example compiled without a cast.

**Keep both checks.** The trace exposed the missing lookup, but even a request for `Tag` wouldn’t prove Claude used it. The improved audit catches both outputs without a trace. If all lookups must finish before writing, our [stricter example](https://github.com/rajudandigam/agent-inspect/blob/main/packages/mcp/README.md#tag-before-write-task-contract) also rejects `Badge → write → Tag`.

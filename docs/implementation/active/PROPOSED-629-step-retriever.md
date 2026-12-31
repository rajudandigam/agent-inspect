# PROPOSED — `step.retriever` for document Q&A traces (#629)

> **Status:** draft for format review, revised after the maintainer's format review on #676. **No public API, CLI or schema change is made by this note.** The four open questions below are not decided.
> Source: [#629](https://github.com/rajudandigam/agent-inspect/issues/629) and the format review on [#676](https://github.com/rajudandigam/agent-inspect/pull/676).

## Problem

A document Q&A run that retrieves the right document and one that retrieves the wrong document produce the same execution tree today. `step()` / `step.tool()` don't record the return value, and step `metadata` is written when the step starts, before the retrieval runs, so the retrieved IDs can't be attached.

## Proposed call

```ts
const chunks = await step.retriever(
  "retrieve-documents",
  () => retrieve(question),
  {
    documentIds: (chunks) => chunks.map((chunk) => chunk.id), // optional
  },
);
```

## Agreed direction

From the format review on #676 and the earlier call on #629:

- Queries, document text, chunk text and raw results are never written to the trace.
- An array result records its **count** by default.
- A bounded list of **opaque IDs** is recorded only when the caller passes the selector.
- Zero matches (`empty`), a failed lookup (`status: "error"`) and unknown or missing evidence are recorded differently.
- Bounds: at most 20 IDs, each a string of up to 128 characters, passed through write-time redaction, with a truncation flag when anything is dropped. IDs stay opaque and are never treated as document text.

## IDs: documents, chunks and revisions

`documentIds` accepts **any opaque ID string** the caller chooses. The format treats a document ID, a chunk ID and a revision ID the same way, so a caller who needs chunk-level evidence returns chunk IDs:

```ts
documentIds: (chunks) => chunks.map((c) => `${c.docId}@${c.revision}#chunk-${c.index}`)
// e.g. "leave-policy-v3@r2#chunk-12"
```

Why this matters: in RAG pipelines the wrong passage is often a chunk of the right document. With document IDs only, a run that returned the right policy but the wrong passage looks the same as a good run.

| Case | Retriever returns | Recorded with chunk IDs |
| --- | --- | --- |
| Right passage | `leave-policy-v3#chunk-12` | `nonempty`, 1 result, `leave-policy-v3#chunk-12` |
| Right document, wrong passage | `leave-policy-v3#chunk-3` | `nonempty`, 1 result, `leave-policy-v3#chunk-3` |

The alternative is a separate optional `chunkIds` selector beside `documentIds`, with the same bounds and privacy rules. One selector keeps the call smaller; two selectors make the level explicit in the trace. This is open question 3.

## The cases

Same question ("How many leave days do I get?"), three in-memory policy documents, deterministic fixtures.

| Case | Retriever returns | Today's `view --verbose` | Proposed `retrieval` |
| --- | --- | --- | --- |
| Right | `[{ id: "leave-policy-v3" }]` | `✔ tool:retrieve-documents` | `nonempty`, 1 result, `leave-policy-v3` |
| Wrong | `[{ id: "travel-policy-v1" }]` | `✔ tool:retrieve-documents` (identical) | `nonempty`, 1 result, `travel-policy-v1` |
| Empty | `[]` | `✔ tool:retrieve-documents` (identical) | `empty`, 0 results |
| Failed lookup | retriever throws | `✖` with error | existing `status: "error"` and `error`, no `retrieval` block |
| Missing evidence | result isn't an array, or the selector throws or returns non-strings | — | `outcome: "unknown"`, `reason: "result_not_array"` or `"selector_failed"` |

`nonempty` only says that something came back. It says nothing about whether it was the right passage; the IDs are what tell the right and wrong cases apart.

## Proposed trace row (schema 1.0)

New writer examples use the current persisted schema 1.0. Traces in 0.1 and 0.2 remain readable and are not rewritten.

Wrong case, with IDs:

```json
{"schemaVersion":"1.0","eventId":"tool_1","runId":"run_example","parentId":"run_1","kind":"TOOL","name":"retrieve-documents","status":"ok","timestamp":"2026-12-28T00:00:00.000Z","startedAt":"2026-12-28T00:00:00.000Z","endedAt":"2026-12-28T00:00:00.001Z","durationMs":1,"confidence":"explicit","source":{"type":"manual"},"attributes":{"retrieverName":"retrieve-documents"},"retrieval":{"outcome":"nonempty","resultCount":1,"documentIds":["travel-policy-v1"],"documentIdsTruncated":false}}
```

Without a selector the same row carries only `"retrieval":{"outcome":"nonempty","resultCount":1}`.

`kind` stays `TOOL` here, matching the option of keeping the existing tool type (question 1). With a dedicated type it would be `RETRIEVER`. Readers that don't know `retrieval` ignore it, as they ignore other unknown optional fields today.

## Proposed `view --verbose`

```text
Execution Tree:
✔ retriever:retrieve-documents (1ms)
  type: tool
  retrieval: nonempty · 1 result · ids: travel-policy-v1
✔ llm:gpt-4o-mini (0ms)
  type: llm
  metadata: {"model":"gpt-4o-mini"}
```

Empty case:

```text
✔ retriever:retrieve-documents (1ms)
  type: tool
  retrieval: empty · 0 results
```

## Open questions (not decided)

1. **Step type.** A new `StepType` `"retriever"` is easier to see in `view`. Keeping `"tool"` with a `retrieval` block avoids changing existing tool-step readers and contracts. A dedicated type needs a compatibility story for those readers.
2. **Field or event.** An optional `retrieval` field on the completed step, or a separate event. Existing readers must keep ignoring unknown fields either way; a new event also needs a schema-compatibility note.
3. **Chunk IDs vs document IDs.** One `documentIds` selector that accepts any opaque ID (above), or a separate `chunkIds` selector with the same bounds and privacy rules. Chunk text is never written in either case.
4. **`RETRIEVER` mapping.** Map retriever steps to the existing `RETRIEVER` kind in the v1.0 reader and OpenInference export in the same change, or capture first and record the mapping as a follow-up.

## Out of scope here

CLI rendering, documentation and empty-result checks (#632) are handled separately by the maintainer.

# PROPOSED — `step.retriever` for document Q&A traces (#629)

> **Status:** draft for format review. **No public API, CLI or schema change is made by this note.**
> Source: [#629](https://github.com/rajudandigam/agent-inspect/issues/629) and the maintainer's reply on it.

## Problem

A document Q&A run that retrieves the right document and one that retrieves the wrong document produce the same execution tree today. `step()` / `step.tool()` don't record the return value, and step `metadata` is written on `step_started`, before the retrieval runs, so the retrieved IDs can't be attached.

## Proposed call

```ts
const docs = await step.retriever(
  "retrieve-documents",
  () => retrieve(question),
  {
    documentIds: (docs) => docs.map((doc) => doc.id), // optional
  },
);
```

Rules:

- An array result records its **count** by default.
- A bounded list of **opaque IDs** is recorded only when the caller passes `documentIds`.
- Queries, document text and raw results are never written to the trace.
- Zero matches, a failed lookup and missing evidence are recorded differently (see below).

## The three cases

Same question ("How many leave days do I get?"), three in-memory policy documents, deterministic fixtures.

| Case | Retriever returns | Today's `view --verbose` | Proposed `retrieval` |
| --- | --- | --- | --- |
| Right | `[{ id: "leave-policy-v3" }]` | `✔ tool:retrieve-documents` | `matched`, 1 result, `leave-policy-v3` |
| Wrong | `[{ id: "travel-policy-v1" }]` | `✔ tool:retrieve-documents` (identical) | `matched`, 1 result, `travel-policy-v1` |
| Empty | `[]` | `✔ tool:retrieve-documents` (identical) | `empty`, 0 results |

Two more states the format has to keep apart:

| Case | What happens | Proposed record |
| --- | --- | --- |
| Failed lookup | retriever throws | existing `status: "error"` + `error`, no `retrieval` block |
| Missing evidence | result isn't an array, or the selector throws / returns non-strings | `retrieval: { outcome: "unknown", reason: "result_not_array" \| "selector_failed" }` |

## Proposed trace rows (schema 0.1)

`step_started` (no change in shape; new step type):

```json
{"schemaVersion":"0.1","event":"step_started","runId":"run_example","stepId":"step_example","name":"retriever:retrieve-documents","type":"retriever","startTime":1798500000000,"metadata":{"retrieverName":"retrieve-documents"}}
```

`step_completed` for the **wrong** case (new optional `retrieval` block):

```json
{"schemaVersion":"0.1","event":"step_completed","runId":"run_example","stepId":"step_example","status":"success","endTime":1798500000001,"durationMs":1,"retrieval":{"outcome":"matched","resultCount":1,"documentIds":["travel-policy-v1"],"documentIdsTruncated":false}}
```

Without a selector the same step records only `{"outcome":"matched","resultCount":1}`.

Bounds: at most 20 IDs, each a string of up to 128 characters, passed through the existing write-time redaction; anything over the limit sets `documentIdsTruncated: true`.

## Proposed `view --verbose`

```text
Execution Tree:
✔ retriever:retrieve-documents (1ms)
  type: retriever
  retrieval: matched · 1 result · ids: travel-policy-v1
✔ llm:gpt-4o-mini (0ms)
  type: llm
  metadata: {"model":"gpt-4o-mini"}
```

Empty case:

```text
✔ retriever:retrieve-documents (1ms)
  type: retriever
  retrieval: empty · 0 results
```

## Open questions for review

1. New `StepType` `"retriever"`, or keep `"tool"` and add the `retrieval` block?
2. `retrieval` as a new optional field on `step_completed`, or a separate event? Existing readers must keep ignoring unknown fields.
3. Chunk-level IDs: in RAG pipelines the wrong passage is often a chunk of the right document, so a document ID alone can hide it. Options: let `documentIds` return any opaque ID (for example `leave-policy-v3#chunk-12`), or add an optional `chunkIds` selector with the same bounds.
4. Map `retriever` steps to the existing `RETRIEVER` kind in the v1.0 reader and OpenInference export in the same change, or later?

## Out of scope here

CLI rendering, documentation and empty-result checks (#632) are handled separately by the maintainer.

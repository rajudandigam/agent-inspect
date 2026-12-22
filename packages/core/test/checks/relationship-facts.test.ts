import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildTraceFacts, deriveRelationshipFacts } from "../../src/checks/trace-facts.js";
import { inspectRun } from "../../src/inspect-run.js";
import {
  BUILTIN_MAPPING_LEDGERS,
  getMappingLedger,
} from "../../src/readers/mapping-ledger.js";
import { openTraceDirectory } from "../../src/readers/index.js";
import { createOmittedPayloadCommitment } from "../../src/safety/omitted-payload.js";
import { extractSessionWorkflowMetadata } from "../../src/sessions/metadata.js";
import { step } from "../../src/step.js";
import type { PersistedInspectEvent } from "../../src/types/persisted-inspect-event.js";

function event(
  eventId: string,
  overrides: Partial<PersistedInspectEvent> = {},
): PersistedInspectEvent {
  return {
    schemaVersion: "0.2",
    eventId,
    runId: "run-a",
    kind: "LOGIC",
    name: eventId,
    status: "ok",
    timestamp: "2026-09-12T10:00:00.000Z",
    confidence: "explicit",
    source: { type: "manual" },
    ...overrides,
  };
}

describe("6.22 relationship facts", () => {
  it("derives parent-child and explicit retry/evidence edges without inventing time links", () => {
    const events = [
      event("root"),
      event("child", { parentId: "root", kind: "TOOL", name: "tool:charge" }),
      event("retry", {
        attributes: { retryOf: "run-a", attempt: 2, operationId: "op-1" },
      }),
      event("proof", { attributes: { evidenceFor: "child" } }),
    ];
    const { relationships, diagnostics } = deriveRelationshipFacts(events);
    expect(relationships.some((r) => r.type === "parent-child" && r.toEventId === "child")).toBe(
      true,
    );
    expect(relationships.some((r) => r.type === "retry-of")).toBe(true);
    expect(relationships.some((r) => r.type === "evidence-for" && r.toEventId === "child")).toBe(
      true,
    );
    expect(diagnostics.some((d) => d.code === "AI_RELATIONSHIP_PARENT_MISSING")).toBe(false);

    const facts = buildTraceFacts(events);
    expect(facts.relationships.length).toBeGreaterThan(0);
    expect(facts.relationshipDiagnostics).toEqual(diagnostics);
  });

  it("reports unsupported relationship types without flattening", () => {
    const { diagnostics } = deriveRelationshipFacts([
      event("x", { attributes: { relationshipType: "telepathy" } }),
    ]);
    expect(diagnostics.some((d) => d.code === "AI_RELATIONSHIP_UNSUPPORTED_TYPE")).toBe(true);
  });

  it("derives attempt-of edges from nested step() metadata", async () => {
    const traceDir = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-rel-facts-"));
    try {
      await inspectRun(
        "nested-metadata-attempt-of",
        async () => {
          await step("first", async () => "ok", {
            type: "tool",
            metadata: { attempt: 1, operationId: "op-nested" },
          });
          await step("second", async () => "ok", {
            type: "tool",
            metadata: { attempt: 2, attemptOf: "op-attempt-of" },
          });
        },
        { traceDir, silent: true },
      );

      const read = await openTraceDirectory(traceDir);
      const { relationships } = deriveRelationshipFacts(read.events);
      const attemptEdges = relationships.filter((r) => r.type === "attempt-of");

      expect(attemptEdges).toHaveLength(2);
      expect(
        attemptEdges.some(
          (r) => r.externalRef === "op-nested" && r.confidence === "explicit",
        ),
      ).toBe(true);
      expect(
        attemptEdges.some(
          (r) => r.externalRef === "op-attempt-of" && r.confidence === "explicit",
        ),
      ).toBe(true);
      expect(
        buildTraceFacts(read.events).relationships.filter((r) => r.type === "attempt-of"),
      ).toEqual(attemptEdges);
    } finally {
      await rm(traceDir, { recursive: true, force: true });
    }
  });

  it("prefers top-level attemptOf/operationId over nested metadata values", () => {
    const events = [
      event("top-attempt-of", {
        attributes: {
          attempt: 1,
          attemptOf: "top-attempt-ref",
          operationId: "top-op-ref",
          metadata: { attemptOf: "nested-attempt-ref", operationId: "nested-op-ref" },
        },
      }),
      event("top-operation-id", {
        attributes: {
          attempt: 2,
          operationId: "top-op-ref",
          metadata: { attemptOf: "nested-attempt-ref", operationId: "nested-op-ref" },
        },
      }),
      event("nested-attempt-of-over-nested-op", {
        attributes: {
          metadata: {
            attempt: 3,
            attemptOf: "nested-attempt-ref",
            operationId: "nested-op-ref",
          },
        },
      }),
      event("whitespace-top-falls-through", {
        attributes: {
          attempt: 4,
          attemptOf: "   ",
          operationId: " ",
          metadata: { operationId: "ws-fallback" },
        },
      }),
      event("array-metadata-ignored", {
        attributes: {
          attempt: 5,
          metadata: ["ignored"],
        },
      }),
    ];
    const { relationships } = deriveRelationshipFacts(events);
    expect(
      relationships.find((r) => r.type === "attempt-of" && r.fromEventId === "top-attempt-of")
        ?.externalRef,
    ).toBe("top-attempt-ref");
    expect(
      relationships.find((r) => r.type === "attempt-of" && r.fromEventId === "top-operation-id")
        ?.externalRef,
    ).toBe("top-op-ref");
    expect(
      relationships.find(
        (r) => r.type === "attempt-of" && r.fromEventId === "nested-attempt-of-over-nested-op",
      )?.externalRef,
    ).toBe("nested-attempt-ref");
    expect(
      relationships.find(
        (r) => r.type === "attempt-of" && r.fromEventId === "whitespace-top-falls-through",
      )?.externalRef,
    ).toBe("ws-fallback");
    expect(
      relationships.find(
        (r) => r.type === "attempt-of" && r.fromEventId === "array-metadata-ignored",
      ),
    ).toBeUndefined();
  });
});

describe("6.22 mapping ledger", () => {
  it("exposes pinned OpenInference and OTLP ledgers", () => {
    expect(BUILTIN_MAPPING_LEDGERS.length).toBeGreaterThanOrEqual(2);
    expect(getMappingLedger("otlp-json-to-agent-inspect")?.convention?.version).toBe("1.36.0");
    expect(getMappingLedger("openinference-to-agent-inspect")?.knownLosses.length).toBeGreaterThan(
      0,
    );
  });
});

describe("6.22 operation identity metadata", () => {
  it("extracts operationId attemptId fallbackOf and idempotencyKey", () => {
    expect(
      extractSessionWorkflowMetadata({
        operationId: "op-9",
        attemptId: "att-1",
        attemptNumber: 2,
        fallbackOf: "op-8",
        idempotencyKey: "idem-1",
      }),
    ).toMatchObject({
      operationId: "op-9",
      attemptId: "att-1",
      attemptNumber: 2,
      fallbackOf: "op-8",
      idempotencyKey: "idem-1",
    });
  });
});

describe("6.22 omitted payload commitment", () => {
  it("creates a sha256 digest without retaining payload", () => {
    const commitment = createOmittedPayloadCommitment('{"secret":true}', {
      contentType: "application/json",
      shape: "object",
    });
    expect(commitment.algorithm).toBe("sha256");
    expect(commitment.digest).toHaveLength(64);
    expect(commitment.byteLength).toBeGreaterThan(0);
    expect(commitment.capturePolicy).toBe("digest-only");
  });
});

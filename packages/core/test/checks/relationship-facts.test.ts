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

  it("derives attempt-of edges from nested step metadata after reopening a trace", async () => {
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
      const started = read.events.filter(
        (event) => event.attributes?.legacyEvent === "step_started",
      );
      const { relationships } = deriveRelationshipFacts(read.events);
      const attemptEdges = relationships.filter((relationship) => relationship.type === "attempt-of");

      expect(started).toHaveLength(2);
      expect(attemptEdges).toHaveLength(2);
      expect(attemptEdges).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            fromEventId: started[0]?.eventId,
            externalRef: "op-nested",
            confidence: "explicit",
            basis: ["attributes.metadata.attempt", "attributes.metadata.operationId"],
          }),
          expect.objectContaining({
            fromEventId: started[1]?.eventId,
            externalRef: "op-attempt-of",
            confidence: "explicit",
            basis: ["attributes.metadata.attempt", "attributes.metadata.attemptOf"],
          }),
        ]),
      );
      expect(
        buildTraceFacts(read.events).relationships.filter((relationship) => relationship.type === "attempt-of"),
      ).toEqual(attemptEdges);
    } finally {
      await rm(traceDir, { recursive: true, force: true });
    }
  });

  it("covers direct, nested, empty, conflict, and invalid attempt identity", () => {
    const events = [
      event("direct-attempt-of", {
        attributes: { attempt: 1, attemptOf: "direct-attempt-ref", operationId: "direct-op-ref" },
      }),
      event("direct-operation-id", {
        attributes: { attemptNumber: 2, operationId: "direct-op-only" },
      }),
      event("nested-attempt-of", {
        attributes: { metadata: { attempt: 3, attemptOf: "nested-attempt-ref", operationId: "nested-op-ref" } },
      }),
      event("empty-and-array", {
        attributes: {
          attempt: 4,
          attemptOf: "   ",
          operationId: "",
          metadata: ["ignored"],
        },
      }),
      event("absent-ids", { attributes: { attempt: 5 } }),
      event("zero-attempt", { attributes: { attempt: 0, operationId: "op-zero" } }),
      event("invalid-attempt", { attributes: { attempt: 1.5, operationId: "op-frac" } }),
      event("name-and-time-only", {
        name: "tool:lookup",
        timestamp: "2026-09-12T10:00:01.000Z",
        attributes: { attemptNumber: 6 },
      }),
      event("direct-wins-conflict", {
        attributes: {
          attempt: 1,
          attemptOf: "direct-winner",
          metadata: { attempt: 1, attemptOf: "nested-loser" },
        },
      }),
      event("attempt-number-conflict", {
        attributes: {
          attempt: 1,
          operationId: "op-attempt-conflict",
          metadata: { attempt: 2, operationId: "op-attempt-conflict" },
        },
      }),
      event("duplicate-source", {
        attributes: { attempt: 7, operationId: "op-dup" },
      }),
      event("duplicate-source", {
        attributes: { attempt: 7, operationId: "op-dup" },
      }),
    ];

    const { relationships, diagnostics } = deriveRelationshipFacts(events);
    const attemptEdges = relationships.filter((relationship) => relationship.type === "attempt-of");

    expect(
      attemptEdges.find((relationship) => relationship.fromEventId === "direct-attempt-of"),
    ).toMatchObject({
      externalRef: "direct-attempt-ref",
      basis: ["attributes.attempt", "attributes.attemptOf"],
    });
    expect(
      attemptEdges.find((relationship) => relationship.fromEventId === "direct-operation-id"),
    ).toMatchObject({
      externalRef: "direct-op-only",
      basis: ["attributes.attemptNumber", "attributes.operationId"],
    });
    expect(
      attemptEdges.find((relationship) => relationship.fromEventId === "nested-attempt-of"),
    ).toMatchObject({
      externalRef: "nested-attempt-ref",
      basis: ["attributes.metadata.attempt", "attributes.metadata.attemptOf"],
    });
    expect(attemptEdges.find((relationship) => relationship.fromEventId === "empty-and-array")).toBeUndefined();
    expect(attemptEdges.find((relationship) => relationship.fromEventId === "absent-ids")).toBeUndefined();
    expect(attemptEdges.find((relationship) => relationship.fromEventId === "zero-attempt")).toBeUndefined();
    expect(attemptEdges.find((relationship) => relationship.fromEventId === "invalid-attempt")).toBeUndefined();
    expect(attemptEdges.find((relationship) => relationship.fromEventId === "name-and-time-only")).toBeUndefined();
    expect(
      attemptEdges.find((relationship) => relationship.fromEventId === "direct-wins-conflict"),
    ).toMatchObject({
      externalRef: "direct-winner",
      confidence: "explicit",
    });
    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "AI_RELATIONSHIP_IDENTITY_CONFLICT" &&
          diagnostic.eventId === "direct-wins-conflict",
      ),
    ).toBe(true);
    expect(
      attemptEdges.find((relationship) => relationship.fromEventId === "attempt-number-conflict"),
    ).toBeUndefined();
    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "AI_RELATIONSHIP_IDENTITY_CONFLICT" &&
          diagnostic.eventId === "attempt-number-conflict",
      ),
    ).toBe(true);
    expect(attemptEdges.filter((relationship) => relationship.fromEventId === "duplicate-source")).toHaveLength(1);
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

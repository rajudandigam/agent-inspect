import { describe, expect, it } from "vitest";

import type { TraceEvent } from "../../src/types.js";
import type { InspectRunTree } from "../../src/types/inspect-event.js";

import { exportOtlpJson } from "../../src/exporters/otlp-json-exporter.js";
import { exportRunTree } from "../../src/exporters/index.js";
import { manualTraceEventsToRunTree } from "../../src/exporters/manual-trace-adapter.js";
import { IDENTITY_CONFLICT_ATTR } from "../../src/persisted/delivery-identity.js";

function treeWithTokens(): TraceEvent[] {
  return [
    {
      schemaVersion: "0.1",
      event: "run_started",
      timestamp: 1,
      runId: "run_ot",
      name: "ot",
      startTime: 1,
    },
    {
      schemaVersion: "0.1",
      event: "step_started",
      timestamp: 10,
      runId: "run_ot",
      stepId: "llm1",
      name: "gen",
      type: "llm",
      startTime: 10,
      metadata: {
        model: "m",
        tokens: { input: 3, output: 4 },
      },
    },
    {
      schemaVersion: "0.1",
      event: "step_completed",
      timestamp: 20,
      runId: "run_ot",
      stepId: "llm1",
      status: "success",
      endTime: 20,
      durationMs: 10,
    },
    {
      schemaVersion: "0.1",
      event: "run_completed",
      timestamp: 30,
      runId: "run_ot",
      status: "success",
      endTime: 30,
      durationMs: 29,
    },
  ];
}

function attrsOf(content: string): Array<{ key: string; value: Record<string, unknown> }> {
  const parsed = JSON.parse(content) as {
    resourceSpans: {
      scopeSpans: { spans: { attributes: Array<{ key: string; value: Record<string, unknown> }> }[] }[];
    }[];
  };
  return parsed.resourceSpans[0]!.scopeSpans[0]!.spans[0]!.attributes;
}

describe("OTLP cache counters", () => {
  const read = "gen_ai.usage.cache_read.input_tokens";
  const write = "gen_ai.usage.cache_write.input_tokens";

  function treeFor(tokens: unknown) {
    const tree = manualTraceEventsToRunTree(treeWithTokens());
    tree.children[0]!.event.attributes = { tokens };
    return tree;
  }

  it.each([
    { tokens: { cached: 3, cacheWrite: 2 }, expected: { [read]: "3", [write]: "2" } },
    { tokens: { cached: 0, cacheWrite: 0 }, expected: { [read]: "0", [write]: "0" } },
    { tokens: { cached: 3 }, expected: { [read]: "3" } },
    { tokens: { cacheWrite: 2 }, expected: { [write]: "2" } },
    { tokens: {}, expected: {} },
  ])("preserves explicit counts independently for $tokens", ({ tokens, expected }) => {
    const tree = treeFor({ input: 11, output: 4, total: 15, reasoning: 1, ...tokens });
    const attrs = attrsOf(exportOtlpJson(tree).content).filter((a) =>
      a.key.startsWith("gen_ai.usage."),
    );
    const values = {
      "gen_ai.usage.input_tokens": "11",
      "gen_ai.usage.output_tokens": "4",
      ...expected,
    };
    expect(attrs).toHaveLength(Object.keys(values).length);
    for (const [key, intValue] of Object.entries(values)) {
      expect(attrs).toContainEqual({ key, value: { intValue } });
    }
  });

  it("skips invalid counts without dropping a valid sibling or inventing totals", () => {
    for (const bad of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "3", true, null]) {
      for (const [invalid, valid] of [["cached", "cacheWrite"], ["cacheWrite", "cached"]] as const) {
        const tree = treeFor({ [invalid]: bad, [valid]: 0 });
        const attrs = attrsOf(exportOtlpJson(tree).content);
        expect(attrs.filter((a) => a.key.startsWith("gen_ai.usage."))).toEqual([
          { key: valid === "cached" ? read : write, value: { intValue: "0" } },
        ]);
      }
    }
  });

  it("ignores inherited counters and non-record usage", () => {
    for (const tokens of [Object.create({ cached: 7 }), Object.assign([], { cacheWrite: 2 }), null]) {
      const attrs = attrsOf(exportOtlpJson(treeFor(tokens)).content);
      expect(attrs.some((a) => a.key === read || a.key === write)).toBe(false);
    }
  });

  it.each(["local", "share", "strict"] as const)("keeps %s exports bounded", (redactionProfile) => {
    const tree = treeFor({ input: 11, output: 4, cached: 3, cacheWrite: 2, note: "PRIVATE_FIXTURE_FIELD" });
    const before = JSON.stringify(tree);
    for (const includeAttributes of [false, true]) {
      const { content } = exportRunTree(tree, { format: "otlp-json", redactionProfile, includeAttributes });
      const usage = attrsOf(content).filter((a) => a.key.startsWith("gen_ai.usage."));
      if (redactionProfile === "strict") {
        expect(usage).toEqual([]);
      } else {
        expect(usage).toContainEqual({ key: read, value: { intValue: "3" } });
        expect(usage).toContainEqual({ key: write, value: { intValue: "2" } });
      }
      expect(content).not.toContain("PRIVATE_FIXTURE_FIELD");
    }
    expect(JSON.stringify(tree)).toBe(before);
  });
});

describe("exportOtlpJson", () => {
  it("emits bounded operation/attempt/retry identity without includeAttributes", () => {
    const events: TraceEvent[] = [
      {
        schemaVersion: "0.1",
        event: "run_started",
        timestamp: 1,
        runId: "run_id_map",
        name: "id-map",
        startTime: 1,
      },
      {
        schemaVersion: "0.1",
        event: "step_started",
        timestamp: 10,
        runId: "run_id_map",
        stepId: "a2",
        parentId: "op1",
        name: "retrieve_policy",
        type: "tool",
        startTime: 10,
        metadata: {
          operationId: "op1",
          attemptId: "a2",
          retryOf: "a1",
          attemptNumber: 2,
          secretPreview: "should-not-appear-without-includeAttributes",
        },
      },
      {
        schemaVersion: "0.1",
        event: "step_completed",
        timestamp: 20,
        runId: "run_id_map",
        stepId: "a2",
        status: "success",
        endTime: 20,
        durationMs: 10,
      },
      {
        schemaVersion: "0.1",
        event: "run_completed",
        timestamp: 30,
        runId: "run_id_map",
        status: "success",
        endTime: 30,
        durationMs: 29,
      },
    ];
    const tree = manualTraceEventsToRunTree(events);
    const r = exportOtlpJson(tree);
    const attrs = attrsOf(r.content);
    const byKey = Object.fromEntries(attrs.map((a) => [a.key, a.value]));
    expect(byKey["agent_inspect.operation_id"]).toEqual({ stringValue: "op1" });
    expect(byKey["agent_inspect.attempt_id"]).toEqual({ stringValue: "a2" });
    expect(byKey["agent_inspect.retry_of"]).toEqual({ stringValue: "a1" });
    expect(byKey["agent_inspect.attempt_number"]).toEqual({ intValue: "2" });
    expect(attrs.some((a) => a.key.includes("secretPreview"))).toBe(false);
    expect(r.warnings.some((w) => w.includes("operationId/attemptId/retryOf"))).toBe(true);
  });

  it("omits identity attributes when source did not record them", () => {
    const tree = manualTraceEventsToRunTree(treeWithTokens());
    const attrs = attrsOf(exportOtlpJson(tree).content);
    expect(attrs.some((a) => a.key === "agent_inspect.operation_id")).toBe(false);
    expect(attrs.some((a) => a.key === "agent_inspect.attempt_id")).toBe(false);
    expect(attrs.some((a) => a.key === "agent_inspect.retry_of")).toBe(false);
  });

  it("has resourceSpans with spans", () => {
    const tree = manualTraceEventsToRunTree(treeWithTokens());
    const r = exportOtlpJson(tree);
    const o = JSON.parse(r.content) as {
      resourceSpans: { scopeSpans: { spans: { traceId: string }[] }[] }[];
    };
    expect(Array.isArray(o.resourceSpans)).toBe(true);
    expect(o.resourceSpans[0]!.scopeSpans[0]!.spans.length).toBe(1);
    expect(o.resourceSpans[0]!.scopeSpans[0]!.spans[0]!.traceId.length).toBeGreaterThan(10);
  });

  it("deterministic trace id", () => {
    const tree = manualTraceEventsToRunTree(treeWithTokens());
    type P = {
      resourceSpans: { scopeSpans: { spans: { traceId: string }[] }[] }[];
    };
    const p1 = JSON.parse(exportOtlpJson(tree).content) as P;
    const p2 = JSON.parse(exportOtlpJson(tree).content) as P;
    expect(p1.resourceSpans[0]!.scopeSpans[0]!.spans[0]!.traceId).toBe(
      p2.resourceSpans[0]!.scopeSpans[0]!.spans[0]!.traceId,
    );
  });

  it("emits exact nanosecond timestamps as decimal strings for realistic epochs", () => {
    // Realistic epochs exceed Number.MAX_SAFE_INTEGER once scaled to ns.
    const startMs = 1_750_000_000_123;
    const durationMs = 456;
    const events: TraceEvent[] = [
      {
        schemaVersion: "0.1",
        event: "run_started",
        timestamp: startMs,
        runId: "run_ns",
        name: "ns",
        startTime: startMs,
      },
      {
        schemaVersion: "0.1",
        event: "step_started",
        timestamp: startMs,
        runId: "run_ns",
        stepId: "s",
        name: "x",
        type: "logic",
        startTime: startMs,
      },
      {
        schemaVersion: "0.1",
        event: "step_completed",
        timestamp: startMs + durationMs,
        runId: "run_ns",
        stepId: "s",
        status: "success",
        endTime: startMs + durationMs,
        durationMs,
      },
      {
        schemaVersion: "0.1",
        event: "run_completed",
        timestamp: startMs + durationMs,
        runId: "run_ns",
        status: "success",
        endTime: startMs + durationMs,
        durationMs,
      },
    ];
    const tree = manualTraceEventsToRunTree(events);
    const parsed = JSON.parse(exportOtlpJson(tree).content) as {
      resourceSpans: {
        scopeSpans: {
          spans: { startTimeUnixNano: string; endTimeUnixNano?: string }[];
        }[];
      }[];
    };
    const span = parsed.resourceSpans[0]!.scopeSpans[0]!.spans[0]!;
    const expectedStart = BigInt(startMs) * 1_000_000n;
    const expectedEnd = expectedStart + BigInt(durationMs) * 1_000_000n;
    expect(span.startTimeUnixNano).toBe(String(expectedStart));
    expect(span.endTimeUnixNano).toBe(String(expectedEnd));
    expect(BigInt(span.startTimeUnixNano) > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
  });

  it("emits numeric StatusCode and SpanKind enums", () => {
    const tree = manualTraceEventsToRunTree(treeWithTokens());
    const parsed = JSON.parse(exportOtlpJson(tree).content) as {
      resourceSpans: {
        scopeSpans: {
          spans: { kind: number; status: { code: number } }[];
        }[];
      }[];
    };
    const span = parsed.resourceSpans[0]!.scopeSpans[0]!.spans[0]!;
    expect(span.kind).toBe(1);
    expect(span.status.code).toBe(1);
  });

  it("A14: emits identity_conflict.* when direct and nested disagree", () => {
    const tree: InspectRunTree = {
      runId: "run_conflict",
      name: "conflict",
      status: "ok",
      children: [
        {
          depth: 0,
          children: [],
          event: {
            eventId: "e1",
            runId: "run_conflict",
            kind: "TOOL",
            name: "retrieve",
            status: "ok",
            timestamp: 1,
            confidence: "explicit",
            source: { type: "manual" },
            attributes: {
              operationId: "op-direct",
              attemptId: "a-direct",
              attemptNumber: 1,
              retryOf: "prior-direct",
              metadata: {
                operationId: "op-nested",
                attemptId: "a-nested",
                attemptNumber: 2,
                retryOf: "prior-nested",
              },
            },
          },
        },
      ],
      metadata: {
        totalEvents: 1,
        confidenceBreakdown: { explicit: 1, correlated: 0, heuristic: 0, unknown: 0 },
        kinds: {
          RUN: 0,
          AGENT: 0,
          LLM: 0,
          TOOL: 1,
          CHAIN: 0,
          RETRIEVER: 0,
          DECISION: 0,
          RESULT: 0,
          ERROR: 0,
          LOGIC: 0,
          LOG: 0,
          OUTCOME: 0,
        },
      },
    };
    const r = exportOtlpJson(tree);
    const byKey = Object.fromEntries(attrsOf(r.content).map((a) => [a.key, a.value]));
    expect(byKey["agent_inspect.operation_id"]).toEqual({ stringValue: "op-direct" });
    expect(byKey[IDENTITY_CONFLICT_ATTR.operationId]).toEqual({ stringValue: "op-nested" });
    expect(byKey["agent_inspect.attempt_id"]).toEqual({ stringValue: "a-direct" });
    expect(byKey[IDENTITY_CONFLICT_ATTR.attemptId]).toEqual({ stringValue: "a-nested" });
    expect(byKey["agent_inspect.retry_of"]).toEqual({ stringValue: "prior-direct" });
    expect(byKey[IDENTITY_CONFLICT_ATTR.retryOf]).toEqual({ stringValue: "prior-nested" });
    expect(byKey["agent_inspect.attempt_number"]).toEqual({ intValue: "1" });
    expect(byKey[IDENTITY_CONFLICT_ATTR.attemptNumber]).toEqual({ intValue: "2" });
    expect(r.warnings.some((w) => w.includes("Identity representation conflict"))).toBe(true);
  });

  it("AR01: long identity conflict detected before lossy bounding", () => {
    const longA = `${"x".repeat(500)}A`;
    const longB = `${"x".repeat(500)}B`;
    const tree: InspectRunTree = {
      runId: "run_long",
      name: "long",
      status: "ok",
      children: [
        {
          depth: 0,
          children: [],
          event: {
            eventId: "e1",
            runId: "run_long",
            kind: "TOOL",
            name: "retrieve",
            status: "ok",
            timestamp: 1,
            confidence: "explicit",
            source: { type: "manual" },
            attributes: {
              operationId: "op1",
              attemptId: longA,
              attemptNumber: 1,
              metadata: {
                operationId: "op1",
                attemptId: longB,
                attemptNumber: 1,
              },
            },
          },
        },
      ],
      metadata: {
        totalEvents: 1,
        confidenceBreakdown: { explicit: 1, correlated: 0, heuristic: 0, unknown: 0 },
        kinds: {
          RUN: 0,
          AGENT: 0,
          LLM: 0,
          TOOL: 1,
          CHAIN: 0,
          RETRIEVER: 0,
          DECISION: 0,
          RESULT: 0,
          ERROR: 0,
          LOGIC: 0,
          LOG: 0,
          OUTCOME: 0,
        },
      },
    };
    const r = exportOtlpJson(tree, { maxAttributeLength: 500 });
    const byKey = Object.fromEntries(attrsOf(r.content).map((a) => [a.key, a.value]));
    expect(byKey["agent_inspect.attempt_id"]).toEqual({ stringValue: "x".repeat(500) });
    expect(byKey[IDENTITY_CONFLICT_ATTR.fields]).toEqual({ stringValue: "attemptId" });
    expect(r.warnings.some((w) => w.includes("Identity representation conflict"))).toBe(true);
    expect(JSON.stringify(r.content).includes(longA)).toBe(false);
    expect(JSON.stringify(r.content).includes(longB)).toBe(false);
  });

  it("AR03: equal long values do not emit conflict fields", () => {
    const long = `${"y".repeat(500)}Z`;
    const tree: InspectRunTree = {
      runId: "run_eq",
      name: "eq",
      status: "ok",
      children: [
        {
          depth: 0,
          children: [],
          event: {
            eventId: "e1",
            runId: "run_eq",
            kind: "TOOL",
            name: "retrieve",
            status: "ok",
            timestamp: 1,
            confidence: "explicit",
            source: { type: "manual" },
            attributes: {
              attemptId: long,
              metadata: { attemptId: long },
            },
          },
        },
      ],
      metadata: {
        totalEvents: 1,
        confidenceBreakdown: { explicit: 1, correlated: 0, heuristic: 0, unknown: 0 },
        kinds: {
          RUN: 0,
          AGENT: 0,
          LLM: 0,
          TOOL: 1,
          CHAIN: 0,
          RETRIEVER: 0,
          DECISION: 0,
          RESULT: 0,
          ERROR: 0,
          LOGIC: 0,
          LOG: 0,
          OUTCOME: 0,
        },
      },
    };
    const attrs = attrsOf(exportOtlpJson(tree).content);
    expect(attrs.some((a) => a.key === IDENTITY_CONFLICT_ATTR.fields)).toBe(false);
  });

  it("A15: agreeing dual representation does not emit conflict attrs", () => {
    const tree: InspectRunTree = {
      runId: "run_agree",
      name: "agree",
      status: "ok",
      children: [
        {
          depth: 0,
          children: [],
          event: {
            eventId: "e1",
            runId: "run_agree",
            kind: "TOOL",
            name: "retrieve",
            status: "ok",
            timestamp: 1,
            confidence: "explicit",
            source: { type: "manual" },
            attributes: {
              operationId: "op1",
              attemptId: "a1",
              metadata: { operationId: "op1", attemptId: "a1" },
            },
          },
        },
      ],
      metadata: {
        totalEvents: 1,
        confidenceBreakdown: { explicit: 1, correlated: 0, heuristic: 0, unknown: 0 },
        kinds: {
          RUN: 0,
          AGENT: 0,
          LLM: 0,
          TOOL: 1,
          CHAIN: 0,
          RETRIEVER: 0,
          DECISION: 0,
          RESULT: 0,
          ERROR: 0,
          LOGIC: 0,
          LOG: 0,
          OUTCOME: 0,
        },
      },
    };
    const attrs = attrsOf(exportOtlpJson(tree).content);
    expect(attrs.some((a) => a.key === IDENTITY_CONFLICT_ATTR.operationId)).toBe(false);
    expect(attrs.some((a) => a.key === "agent_inspect.operation_id")).toBe(true);
  });
});

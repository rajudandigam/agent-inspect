import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  Agent,
  OpenAIResponsesModel,
  run,
  setTraceProcessors,
  setTracingDisabled,
} from "@openai/agents";
import type { Span, SpanData, Trace, TracingProcessor } from "@openai/agents";
import { afterEach, describe, expect, it } from "vitest";

import { agentInspectProcessor } from "@agent-inspect/openai-agents";
import { createRunStatusRule, runTraceChecks } from "agent-inspect/checks";
import { readTrace } from "agent-inspect/readers";
import type { PersistedInspectEvent } from "agent-inspect/persisted";
import { fileWriter, memoryWriter } from "agent-inspect/writers";
import type { TraceWriter } from "agent-inspect/writers";

function traceFixture(traceId: string, name = "shutdown-workflow"): Trace {
  return {
    type: "trace",
    traceId,
    name,
    groupId: "group-shutdown",
    metadata: {},
  } as Trace;
}

function spanFixture(
  traceId: string,
  spanId: string,
  data: SpanData,
  parentId: string | null = null,
): Span<SpanData> {
  return {
    type: "trace.span",
    traceId,
    spanId,
    parentId,
    spanData: data,
    startedAt: "2026-06-26T00:00:00.000Z",
    endedAt: "2026-06-26T00:00:00.025Z",
    error: null,
  } as Span<SpanData>;
}

function terminalRows(
  events: PersistedInspectEvent[],
  kind?: PersistedInspectEvent["kind"],
): PersistedInspectEvent[] {
  return events.filter(
    (event) => event.status !== "running" && (kind === undefined || event.kind === kind),
  );
}

const tempDirs: string[] = [];

afterEach(() => {
  setTraceProcessors([]);
  setTracingDisabled(false);
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("OpenAI Agents processor shutdown", () => {
  it("lets forceFlush drain without finishing live work", async () => {
    const writer = memoryWriter();
    const processor = agentInspectProcessor({ writer });
    const trace = traceFixture("trace_flush_live");
    const span = spanFixture("trace_flush_live", "span_flush_live", {
      type: "generation",
      model: "gpt-fixture",
    });

    await processor.onTraceStart(trace);
    await processor.onSpanStart(span);
    await processor.forceFlush();

    const events = writer.getEvents();
    expect(events.every((event) => event.status === "running")).toBe(true);
    expect(terminalRows(events)).toHaveLength(0);
  });

  it("finalizes one unfinished span and trace as unknown abandoned-close", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "openai-shutdown-unfinished-"));
    tempDirs.push(dir);
    const processor = agentInspectProcessor({ writer: fileWriter({ dir }) });
    const trace = traceFixture("trace_unfinished");
    const span = spanFixture("trace_unfinished", "span_unfinished", {
      type: "generation",
      model: "gpt-fixture",
    });

    await processor.onTraceStart(trace);
    await processor.onSpanStart(span);
    await processor.shutdown();
    await processor.shutdown();

    const files = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
    expect(files).toHaveLength(1);
    const file = path.join(dir, files[0]!);
    const events = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as PersistedInspectEvent);

    const runEnds = terminalRows(events, "RUN");
    const spanEnds = terminalRows(events, "LLM");
    expect(runEnds).toHaveLength(1);
    expect(spanEnds).toHaveLength(1);
    expect(runEnds[0]).toMatchObject({
      status: "unknown",
      eventId: "openai_agents_trace:trace_unfinished",
      attributes: { lifecycle: "abandoned-close" },
    });
    expect(spanEnds[0]).toMatchObject({
      status: "unknown",
      eventId: "openai_agents_span:span_unfinished",
      parentId: "openai_agents_trace:trace_unfinished",
      attributes: { lifecycle: "abandoned-close" },
    });
    expect(events.some((event) => event.status === "ok")).toBe(false);

    const read = await readTrace({ type: "file", path: file }, { format: "agent-inspect-jsonl" });
    const status = await runTraceChecks({ read }, { rules: [createRunStatusRule()] });
    expect(status.ok).toBe(false);
  });

  it("keeps a completed sibling intact and interrupts only the open child", async () => {
    const writer = memoryWriter();
    const processor = agentInspectProcessor({ writer });
    const trace = traceFixture("trace_partial");
    const agent = spanFixture("trace_partial", "span_agent", {
      type: "agent",
      name: "PartialAgent",
    });
    const done = spanFixture(
      "trace_partial",
      "span_done",
      { type: "function", name: "doneTool", input: "in", output: "out" },
      "span_agent",
    );
    const open = spanFixture(
      "trace_partial",
      "span_open",
      { type: "function", name: "openTool", input: "in", output: "out" },
      "span_agent",
    );

    await processor.onTraceStart(trace);
    await processor.onSpanStart(agent);
    await processor.onSpanStart(done);
    await processor.onSpanEnd(done);
    await processor.onSpanStart(open);
    await processor.shutdown();

    const events = writer.getEvents();
    const doneEnd = events.find(
      (event) => event.eventId === "openai_agents_span:span_done" && event.status !== "running",
    );
    const openEnd = events.find(
      (event) => event.eventId === "openai_agents_span:span_open" && event.status !== "running",
    );
    expect(doneEnd?.status).toBe("ok");
    expect(openEnd?.status).toBe("unknown");
    expect(openEnd?.attributes).toMatchObject({ lifecycle: "abandoned-close" });
    expect(terminalRows(events, "RUN")[0]?.status).toBe("unknown");
  });

  it("finalizes independent traces separately and ignores late callbacks", async () => {
    const writer = memoryWriter();
    const processor = agentInspectProcessor({ writer });
    const first = traceFixture("trace_one", "one");
    const second = traceFixture("trace_two", "two");
    const firstSpan = spanFixture("trace_one", "span_one", {
      type: "custom",
      name: "one-step",
      data: {},
    });
    const secondSpan = spanFixture("trace_two", "span_two", {
      type: "custom",
      name: "two-step",
      data: {},
    });

    await processor.onTraceStart(first);
    await processor.onSpanStart(firstSpan);
    await processor.onTraceStart(second);
    await processor.onSpanStart(secondSpan);
    await processor.onSpanEnd(firstSpan);
    await processor.onTraceEnd(first);
    await processor.shutdown();

    await processor.onSpanEnd(secondSpan);
    await processor.onTraceEnd(second);
    await processor.onTraceStart(traceFixture("trace_late"));

    const events = writer.getEvents();
    expect(
      events.filter((event) => event.runId === "trace_one" && event.kind === "RUN" && event.status !== "running"),
    ).toHaveLength(1);
    expect(
      events.find((event) => event.runId === "trace_one" && event.kind === "RUN" && event.status !== "running")
        ?.status,
    ).toBe("ok");
    expect(
      events.filter((event) => event.runId === "trace_two" && event.status !== "running").map((event) => event.status),
    ).toEqual(["unknown", "unknown"]);
    expect(events.some((event) => event.runId === "trace_late")).toBe(false);
    expect(processor.getDiagnostics().lifecycleWarnings).toBeGreaterThan(0);
  });

  it("treats an exact completed trace as success and shutdown with no work as a no-op", async () => {
    const writer = memoryWriter();
    const processor = agentInspectProcessor({ writer });
    await processor.shutdown();
    expect(writer.getEvents()).toEqual([]);

    const next = agentInspectProcessor({ writer });
    const trace = traceFixture("trace_exact");
    const span = spanFixture("trace_exact", "span_exact", {
      type: "generation",
      model: "gpt-fixture",
    });
    await next.onTraceStart(trace);
    await next.onSpanStart(span);
    await next.onSpanEnd(span);
    await next.onTraceEnd(trace);
    await next.shutdown();
    await next.shutdown();

    const events = writer.getEvents();
    expect(terminalRows(events, "RUN")).toHaveLength(1);
    expect(terminalRows(events, "RUN")[0]?.status).toBe("ok");
    expect(terminalRows(events, "LLM")).toHaveLength(1);
    expect(terminalRows(events, "LLM")[0]?.status).toBe("ok");
  });

  it("shares one close across concurrent shutdown calls", async () => {
    const writer = memoryWriter();
    const processor = agentInspectProcessor({ writer });
    const trace = traceFixture("trace_concurrent");
    const span = spanFixture("trace_concurrent", "span_concurrent", {
      type: "generation",
      model: "gpt-fixture",
    });
    await processor.onTraceStart(trace);
    await processor.onSpanStart(span);
    await Promise.all([processor.shutdown(), processor.shutdown(), processor.shutdown()]);

    const events = writer.getEvents();
    expect(terminalRows(events, "RUN")).toHaveLength(1);
    expect(terminalRows(events, "LLM")).toHaveLength(1);
  });

  it("isolates writer close failures and still records interrupted rows when writes succeed", async () => {
    let closed = 0;
    const events: PersistedInspectEvent[] = [];
    const writer: TraceWriter = {
      async write(event) {
        events.push(event as PersistedInspectEvent);
      },
      async flush() {},
      async close() {
        closed += 1;
        throw new Error("close down");
      },
    };
    const processor = agentInspectProcessor({ writer });
    const trace = traceFixture("trace_writer_fail");
    const span = spanFixture("trace_writer_fail", "span_writer_fail", {
      type: "generation",
      model: "gpt-fixture",
    });
    await processor.onTraceStart(trace);
    await processor.onSpanStart(span);
    await processor.shutdown();
    await processor.shutdown();

    expect(closed).toBe(1);
    expect(processor.getDiagnostics().shutdownFailures).toBe(1);
    expect(terminalRows(events, "RUN")[0]?.status).toBe("unknown");
  });

  it("bounds a hanging writer close with the shutdown timeout", { timeout: 1000 }, async () => {
    const writer: TraceWriter = {
      async write() {},
      async flush() {},
      close() {
        return new Promise(() => {});
      },
    };
    const processor = agentInspectProcessor({ writer });
    const started = Date.now();
    await processor.shutdown(25);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(processor.getDiagnostics().shutdownFailures).toBe(1);
  });

  it("records which callbacks a supported SDK throw delivers and preserves the thrown error", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "openai-shutdown-throw-"));
    tempDirs.push(dir);
    const inner = agentInspectProcessor({ writer: fileWriter({ dir }) });
    const seen: string[] = [];
    const processor: TracingProcessor = {
      onTraceStart: async (trace) => {
        seen.push("onTraceStart");
        await inner.onTraceStart(trace);
      },
      onTraceEnd: async (trace) => {
        seen.push("onTraceEnd");
        await inner.onTraceEnd(trace);
      },
      onSpanStart: async (span) => {
        seen.push("onSpanStart");
        await inner.onSpanStart(span);
      },
      onSpanEnd: async (span) => {
        seen.push("onSpanEnd");
        await inner.onSpanEnd(span);
      },
      forceFlush: async () => inner.forceFlush(),
      shutdown: async (timeout) => inner.shutdown(timeout),
    };

    const thrown = new Error("synthetic provider throw");
    const client = {
      responses: {
        create: async () => {
          throw thrown;
        },
      },
    };
    setTracingDisabled(false);
    setTraceProcessors([processor]);
    const agent = new Agent({
      name: "throw-peer",
      model: new OpenAIResponsesModel(client as never, "gpt-fixture"),
      tools: [],
    });

    let caught: unknown;
    try {
      await run(agent, "offline");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(thrown);
    expect(seen).toContain("onTraceStart");
    expect(seen).toContain("onSpanStart");

    await inner.shutdown();
    const files = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
    expect(files).toHaveLength(1);
    const events = readFileSync(path.join(dir, files[0]!), "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as PersistedInspectEvent);
    const runEnd = terminalRows(events, "RUN")[0];
    expect(runEnd?.status === "ok").toBe(false);
    expect(["error", "unknown"]).toContain(runEnd?.status);
  });
});

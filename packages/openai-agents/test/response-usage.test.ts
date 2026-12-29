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
import type { Span, SpanData, Trace } from "@openai/agents";
import { afterEach, describe, expect, it } from "vitest";

import { agentInspectProcessor } from "@agent-inspect/openai-agents";
import { createLlmUsageRule, runTraceChecks } from "agent-inspect/checks";
import { readTrace } from "agent-inspect/readers";
import type { PersistedInspectEvent } from "agent-inspect/persisted";
import { fileWriter, memoryWriter } from "agent-inspect/writers";

const PRIVATE_PAYLOAD = "PRIVATE_TEST_PAYLOAD";

function traceFixture(overrides: Partial<Trace> = {}): Trace {
  return {
    type: "trace",
    traceId: "trace_response_usage",
    name: "response-usage",
    groupId: "group-usage",
    metadata: {},
    ...overrides,
  } as Trace;
}

function spanFixture<TData extends SpanData>(
  data: TData,
  overrides: Partial<Span<TData>> = {},
): Span<TData> {
  return {
    type: "trace.span",
    traceId: "trace_response_usage",
    spanId: `span_${data.type}`,
    parentId: null,
    spanData: data,
    startedAt: "2026-06-26T00:00:00.000Z",
    endedAt: "2026-06-26T00:00:00.025Z",
    error: null,
    ...overrides,
  } as Span<TData>;
}

function collectStrings(value: unknown): string[] {
  const seen = new Set<unknown>();
  const out: string[] = [];
  const walk = (entry: unknown): void => {
    if (typeof entry === "string") {
      out.push(entry);
      return;
    }
    if (entry === null || typeof entry !== "object" || seen.has(entry)) return;
    seen.add(entry);
    if (Array.isArray(entry)) {
      for (const item of entry) walk(item);
      return;
    }
    for (const item of Object.values(entry)) walk(item);
  };
  walk(value);
  return out;
}

async function completeSpan(data: SpanData): Promise<PersistedInspectEvent[]> {
  const writer = memoryWriter();
  const processor = agentInspectProcessor({ writer });
  const trace = traceFixture();
  const span = spanFixture(data);
  await processor.onTraceStart(trace);
  await processor.onSpanStart(span);
  await processor.onSpanEnd(span);
  await processor.onTraceEnd(trace);
  return writer.getEvents();
}

function completedLlm(events: PersistedInspectEvent[]): PersistedInspectEvent | undefined {
  return events.find((event) => event.kind === "LLM" && event.status !== "running");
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

describe("OpenAI Agents response token usage", () => {
  it("maps generation and response counts identically for 11 + 7 = 18", async () => {
    const counts = {
      input_tokens: 11,
      output_tokens: 7,
      total_tokens: 18,
    };
    const generation = completedLlm(
      await completeSpan({
        type: "generation",
        model: "gpt-fixture",
        usage: counts,
      }),
    );
    const response = completedLlm(
      await completeSpan({
        type: "response",
        response_id: "resp_parity",
        _response: { output: PRIVATE_PAYLOAD, usage: counts },
      }),
    );

    expect(generation?.tokenUsage).toEqual({ input: 11, output: 7, total: 18 });
    expect(response?.tokenUsage).toEqual({ input: 11, output: 7, total: 18 });
  });

  it("preserves explicit zero counts and leaves absent usage unavailable", async () => {
    const zero = completedLlm(
      await completeSpan({
        type: "response",
        response_id: "resp_zero",
        _response: {
          usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
        },
      }),
    );
    const absent = completedLlm(
      await completeSpan({
        type: "response",
        response_id: "resp_absent",
        _response: { output: PRIVATE_PAYLOAD },
      }),
    );

    expect(zero?.tokenUsage).toEqual({ input: 0, output: 0, total: 0 });
    expect(absent?.tokenUsage).toBeUndefined();
  });

  it("leaves partial, contradictory, fractional, and invalid usage unavailable", async () => {
    const cases: Array<{ id: string; usage: unknown }> = [
      { id: "partial", usage: { input_tokens: 11 } },
      { id: "bad-total", usage: { input_tokens: 11, output_tokens: 7, total_tokens: 99 } },
      { id: "fractional", usage: { input_tokens: 11.5, output_tokens: 7, total_tokens: 18.5 } },
      { id: "negative", usage: { input_tokens: -1, output_tokens: 7, total_tokens: 6 } },
      { id: "string", usage: { input_tokens: "11", output_tokens: 7, total_tokens: 18 } },
    ];

    for (const entry of cases) {
      const completed = completedLlm(
        await completeSpan({
          type: "response",
          response_id: `resp_${entry.id}`,
          _response: { output: PRIVATE_PAYLOAD, usage: entry.usage },
        }),
      );
      expect(completed?.tokenUsage, entry.id).toBeUndefined();
    }
  });

  it("maps nested cached and reasoning details only when they fit parent totals", async () => {
    const completed = completedLlm(
      await completeSpan({
        type: "response",
        response_id: "resp_details",
        _response: {
          usage: {
            input_tokens: 11,
            output_tokens: 7,
            total_tokens: 18,
            input_tokens_details: { cached_tokens: 4 },
            output_tokens_details: { reasoning_tokens: 2 },
          },
        },
      }),
    );
    const overflow = completedLlm(
      await completeSpan({
        type: "response",
        response_id: "resp_overflow",
        _response: {
          usage: {
            input_tokens: 11,
            output_tokens: 7,
            total_tokens: 18,
            input_tokens_details: { cached_tokens: 12 },
            output_tokens_details: { reasoning_tokens: 9 },
          },
        },
      }),
    );

    expect(completed?.tokenUsage).toEqual({
      input: 11,
      output: 7,
      total: 18,
      cached: 4,
      reasoning: 2,
    });
    expect(overflow?.tokenUsage).toEqual({ input: 11, output: 7, total: 18 });
  });

  it("records usage only on the completed response span and never persists response content", async () => {
    const writer = memoryWriter();
    const processor = agentInspectProcessor({ writer });
    const trace = traceFixture({ traceId: "trace_response_complete_only" });
    const span = spanFixture(
      {
        type: "response",
        response_id: "resp_complete_only",
        _input: PRIVATE_PAYLOAD,
        _response: {
          output: PRIVATE_PAYLOAD,
          usage: { input_tokens: 11, output_tokens: 7, total_tokens: 18 },
        },
      },
      { traceId: "trace_response_complete_only", spanId: "span_response_complete_only" },
    );

    await processor.onTraceStart(trace);
    await processor.onSpanStart(span);
    const started = writer
      .getEvents()
      .find((event) => event.kind === "LLM" && event.status === "running");
    expect(started?.tokenUsage).toBeUndefined();

    await processor.onSpanEnd(span);
    await processor.onTraceEnd(trace);

    const events = writer.getEvents();
    const completed = completedLlm(events);
    expect(completed?.tokenUsage).toEqual({ input: 11, output: 7, total: 18 });
    expect(collectStrings(events).join("\n")).not.toContain(PRIVATE_PAYLOAD);
  });

  it("does not invoke usage accessors or throw on hostile response objects", async () => {
    const response = { output: PRIVATE_PAYLOAD };
    Object.defineProperty(response, "usage", {
      enumerable: true,
      get() {
        throw new Error("usage accessor");
      },
    });

    const completed = completedLlm(
      await completeSpan({
        type: "response",
        response_id: "resp_accessor",
        _response: response,
      }),
    );
    expect(completed?.status).toBe("ok");
    expect(completed?.tokenUsage).toBeUndefined();
  });

  it("enforces 17 fail and 18 pass on a one-call response fixture and keeps missing usage unverifiable", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "openai-response-usage-"));
    tempDirs.push(dir);
    const writer = fileWriter({ dir });
    const processor = agentInspectProcessor({ writer });
    const trace = traceFixture({ traceId: "trace_budget" });
    const span = spanFixture(
      {
        type: "response",
        response_id: "resp_budget",
        _response: {
          output: PRIVATE_PAYLOAD,
          usage: { input_tokens: 11, output_tokens: 7, total_tokens: 18 },
        },
      },
      { traceId: "trace_budget", spanId: "span_budget" },
    );

    await processor.onTraceStart(trace);
    await processor.onSpanStart(span);
    await processor.onSpanEnd(span);
    await processor.onTraceEnd(trace);
    await processor.forceFlush();
    await processor.shutdown();

    const files = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
    expect(files).toHaveLength(1);
    const file = path.join(dir, files[0]!);
    const raw = readFileSync(file, "utf8");
    expect(raw).not.toContain(PRIVATE_PAYLOAD);
    const read = await readTrace({ type: "file", path: file }, { format: "agent-inspect-jsonl" });

    const over = await runTraceChecks(
      { read },
      { rules: [createLlmUsageRule({ maxTotalTokens: 17 })] },
    );
    const under = await runTraceChecks(
      { read },
      { rules: [createLlmUsageRule({ maxTotalTokens: 18 })] },
    );
    expect(over.ok).toBe(false);
    expect(under.ok).toBe(true);

    const missingDir = mkdtempSync(path.join(os.tmpdir(), "openai-response-missing-"));
    tempDirs.push(missingDir);
    const missingWriter = fileWriter({ dir: missingDir });
    const missingProcessor = agentInspectProcessor({ writer: missingWriter });
    const missingTrace = traceFixture({ traceId: "trace_missing" });
    const missingSpan = spanFixture(
      {
        type: "response",
        response_id: "resp_missing",
        _response: { output: PRIVATE_PAYLOAD },
      },
      { traceId: "trace_missing", spanId: "span_missing" },
    );
    await missingProcessor.onTraceStart(missingTrace);
    await missingProcessor.onSpanStart(missingSpan);
    await missingProcessor.onSpanEnd(missingSpan);
    await missingProcessor.onTraceEnd(missingTrace);
    await missingProcessor.forceFlush();
    await missingProcessor.shutdown();

    const missingFiles = readdirSync(missingDir).filter((name) => name.endsWith(".jsonl"));
    const missingRead = await readTrace(
      { type: "file", path: path.join(missingDir, missingFiles[0]!) },
      { format: "agent-inspect-jsonl" },
    );
    const missing = await runTraceChecks(
      { read: missingRead },
      { rules: [createLlmUsageRule({ maxTotalTokens: 18 })] },
    );
    expect(missing.ok).toBe(false);
    expect(missing.findings[0]?.actual).toMatchObject({ reason: "unverifiable" });
  });
});

function fakeResponse(usage: Record<string, unknown> | undefined) {
  return {
    id: "resp_fake",
    object: "response",
    created_at: 1,
    status: "completed",
    error: null,
    incomplete_details: null,
    instructions: null,
    max_output_tokens: null,
    model: "gpt-fixture",
    output: [
      {
        type: "message",
        id: "msg_fake",
        status: "completed",
        role: "assistant",
        content: [{ type: "output_text", text: "ok", annotations: [] }],
      },
    ],
    parallel_tool_calls: true,
    previous_response_id: null,
    reasoning: { effort: null, summary: null },
    temperature: 1,
    text: { format: { type: "text" } },
    tool_choice: "auto",
    tools: [],
    top_p: 1,
    truncation: "disabled",
    usage,
    metadata: {},
  };
}

function fakeClient(usage: Record<string, unknown> | undefined, stream: boolean) {
  const response = fakeResponse(usage);
  return {
    responses: {
      create: async () => {
        if (!stream) return response;
        const events = [
          { type: "response.created", response },
          {
            type: "response.completed",
            response,
          },
        ];
        return {
          async *[Symbol.asyncIterator]() {
            for (const event of events) yield event;
          },
        };
      },
    },
  };
}

async function runSupportedPeer(options: {
  stream: boolean;
  usage?: Record<string, unknown>;
}): Promise<PersistedInspectEvent[]> {
  const dir = mkdtempSync(path.join(os.tmpdir(), "openai-response-peer-"));
  tempDirs.push(dir);
  const processor = agentInspectProcessor({
    writer: fileWriter({ dir }),
    capture: "metadata-only",
  });
  setTracingDisabled(false);
  setTraceProcessors([processor]);

  const model = new OpenAIResponsesModel(
    fakeClient(options.usage, options.stream) as never,
    "gpt-fixture",
  );
  const agent = new Agent({
    name: "usage-peer",
    model,
    tools: [],
  });

  if (options.stream) {
    const result = await run(agent, "offline", { stream: true });
    for await (const _event of result) {
      // Consume the local fake stream.
    }
    await result.completed;
  } else {
    await run(agent, "offline");
  }

  await processor.forceFlush();
  await processor.shutdown();
  const files = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
  expect(files).toHaveLength(1);
  const raw = readFileSync(path.join(dir, files[0]!), "utf8");
  return raw
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as PersistedInspectEvent);
}

describe("OpenAI Agents supported peer response usage", () => {
  it("maps Responses usage for nonstreaming and streaming local fake providers", async () => {
    const usage = {
      input_tokens: 11,
      output_tokens: 7,
      total_tokens: 18,
      input_tokens_details: { cached_tokens: 3 },
      output_tokens_details: { reasoning_tokens: 1 },
    };

    for (const stream of [false, true]) {
      const events = await runSupportedPeer({ stream, usage });
      const completed = events.filter(
        (event) => event.kind === "LLM" && event.status !== "running",
      );
      expect(completed.length, `stream=${stream}`).toBeGreaterThan(0);
      expect(
        completed.some(
          (event) =>
            event.tokenUsage?.input === 11 &&
            event.tokenUsage.output === 7 &&
            event.tokenUsage.total === 18,
        ),
        `stream=${stream}`,
      ).toBe(true);
      expect(events.every((event) => event.source.name === "@agent-inspect/openai-agents")).toBe(
        true,
      );
    }
  });

  it("leaves peer usage unavailable when the fake provider omits counts", async () => {
    const events = await runSupportedPeer({ stream: false });
    const completed = events.filter(
      (event) => event.kind === "LLM" && event.status !== "running",
    );
    expect(completed.length).toBeGreaterThan(0);
    expect(completed.every((event) => event.tokenUsage === undefined)).toBe(true);
  });
});

import type {
  Span,
  SpanData,
  SpanError,
  Trace,
  TracingProcessor,
} from "@openai/agents";
import { createAdapterPreviewCapture } from "agent-inspect/advanced";
import type {
  AdapterCaptureDiagnostics,
  AdapterDiagnosticListener,
  AdapterPreviewCapture,
  RedactionProfile,
} from "agent-inspect/advanced";
import type {
  PersistedInspectError,
  PersistedInspectEvent,
  PersistedTokenUsage,
} from "agent-inspect/persisted";
import { fileWriter } from "agent-inspect/writers";
import type { TraceWriter, TraceWriterStats } from "agent-inspect/writers";

/**
 * Experimental capture mode for the OpenAI Agents JS adapter.
 *
 * `metadata-only` is the default. `preview` persists bounded, redacted span
 * input/output preview attributes through the shared adapter capture helper.
 *
 * @experimental This package is part of the framework adapter train.
 */
export type AgentInspectOpenAiAgentsCaptureMode = "metadata-only" | "preview";

/**
 * Options for the experimental OpenAI Agents JS tracing processor.
 *
 * @experimental Install processors with `setTraceProcessors([...])`
 * replacement behavior for local-only tracing. Do not use `addTraceProcessor()`
 * as the default path because it preserves the SDK's default exporter.
 */
export interface AgentInspectOpenAiAgentsOptions {
  /**
   * Explicit local writer for persisted v0.2 AgentInspect events.
   */
  writer?: TraceWriter;

  /**
   * Convenience local trace directory for writer-owned persistence.
   */
  traceDir?: string;

  /**
   * Optional workflow name overriding the SDK trace name.
   */
  workflowName?: string;

  /**
   * Capture policy. Defaults to metadata-only.
   *
   * @experimental `preview` persists bounded, redacted span input/output
   * previews. It never persists full span content.
   */
  capture?: AgentInspectOpenAiAgentsCaptureMode;

  /**
   * Redaction profile applied to preview attributes before persistence.
   * `share` and `strict` also cap `maxPreviewChars`.
   *
   * @experimental Effective only when `capture: "preview"`.
   */
  redactionProfile?: RedactionProfile;

  /**
   * Upper bound for each serialized preview attribute. Defaults to 200.
   *
   * @experimental Effective only when `capture: "preview"`.
   */
  maxPreviewChars?: number;

  /**
   * Receives bounded capture diagnostics such as
   * `AI_CAPTURE_FIELD_UNAVAILABLE`. Listener failures are isolated.
   *
   * @experimental
   */
  onDiagnostic?: AdapterDiagnosticListener;
}

export interface AgentInspectOpenAiAgentsDiagnostics {
  writeFailures: number;
  lifecycleWarnings: number;
  flushFailures: number;
  shutdownFailures: number;
  lastError?: string;
  lastWarning?: string;
  runtimeMappingImplemented: true;
  /** Shared preview-capture counters (`@experimental`). */
  capture: AdapterCaptureDiagnostics;
}

export interface AgentInspectOpenAiAgentsProcessor extends TracingProcessor {
  /**
   * Documents the local-only replacement install mode for this adapter.
   *
   * `addTraceProcessor()` remains an advanced user-owned choice outside this
   * package because it can preserve existing/default exporters.
   */
  readonly installMode: "setTraceProcessors";

  /**
   * This processor never installs itself globally and performs no network I/O.
   */
  readonly localOnly: true;

  getDiagnostics(): AgentInspectOpenAiAgentsDiagnostics;
  getWriterStats(): TraceWriterStats | undefined;
}

type ActiveTrace = {
  eventId: string;
  startedAt: string;
  name: string;
};

type ActiveSpan = {
  eventId: string;
  runId: string;
  parentId?: string;
  startedAt: string;
  name: string;
  kind: PersistedInspectEvent["kind"];
};

type SpanDataType = SpanData["type"];

const OPENAI_AGENTS_SOURCE = {
  type: "adapter",
  name: "@agent-inspect/openai-agents",
  version: "experimental",
} as const;

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeError(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== "") {
    return error.message;
  }
  if (typeof error === "string" && error.trim() !== "") {
    return error;
  }
  return "Unknown OpenAI Agents processor error";
}

function durationMs(startedAt: string, endedAt: string): number | undefined {
  const started = Date.parse(startedAt);
  const ended = Date.parse(endedAt);
  if (!Number.isFinite(started) || !Number.isFinite(ended)) return undefined;
  return Math.max(0, ended - started);
}

function countRecordKeys(value: unknown): number | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  return Object.keys(value).length;
}

function normalizeMaxPreviewChars(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return Math.floor(value);
}

function summarizeUnknown(value: unknown): Record<string, unknown> {
  if (value === null) return { type: "null" };
  if (Array.isArray(value)) return { type: "array", itemCount: value.length };

  if (typeof value === "object") {
    return { type: "object", keyCount: countRecordKeys(value) ?? 0 };
  }
  if (typeof value === "string") {
    return { type: "string", length: value.length };
  }
  const valueType = typeof value;
  if (valueType === "number" || valueType === "boolean" || valueType === "bigint") {
    return { type: valueType };
  }
  if (valueType === "undefined") return { type: "undefined" };
  return { type: "unknown" };
}

function summarizeOptionalUnknown(value: unknown): Record<string, unknown> | undefined {
  return value === undefined ? undefined : summarizeUnknown(value);
}

function summarizeError(error: SpanError | null | undefined): PersistedInspectError | undefined {
  if (!error?.message) return undefined;
  return { message: error.message };
}

function readFiniteNonNegative(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function applyCachedAndReasoningFromDetails(
  tokenUsage: PersistedTokenUsage,
  detailRecord: Record<string, unknown>,
): void {
  if (tokenUsage.cached === undefined) {
    const cached = readFiniteNonNegative(
      detailRecord.cached_tokens ?? detailRecord.cached_input_tokens,
    );
    if (cached !== undefined) {
      tokenUsage.cached = cached;
    }
  }

  if (tokenUsage.cacheWrite === undefined) {
    const cacheWrite = readFiniteNonNegative(
      detailRecord.cache_creation_tokens ??
        detailRecord.cached_creation_tokens ??
        detailRecord.cache_write_tokens,
    );
    if (cacheWrite !== undefined) {
      tokenUsage.cacheWrite = cacheWrite;
    }
  }

  if (tokenUsage.reasoning !== undefined) {
    return;
  }
  const reasoning =
    detailRecord.reasoning_tokens ?? detailRecord.output_tokens_details;
  const asNumber = readFiniteNonNegative(reasoning);
  if (asNumber !== undefined) {
    tokenUsage.reasoning = asNumber;
    return;
  }
  if (typeof reasoning === "object" && reasoning !== null && !Array.isArray(reasoning)) {
    const nested = readFiniteNonNegative(
      (reasoning as Record<string, unknown>).reasoning_tokens,
    );
    if (nested !== undefined) {
      tokenUsage.reasoning = nested;
    }
  }
}

function summarizeUsage(usage: unknown): PersistedTokenUsage | undefined {
  if (typeof usage !== "object" || usage === null || Array.isArray(usage)) {
    return undefined;
  }

  const record = usage as Record<string, unknown>;
  const tokenUsage: PersistedTokenUsage = {};
  if (typeof record.input_tokens === "number" && Number.isFinite(record.input_tokens)) {
    tokenUsage.input = record.input_tokens;
  }
  if (typeof record.output_tokens === "number" && Number.isFinite(record.output_tokens)) {
    tokenUsage.output = record.output_tokens;
  }
  if (tokenUsage.input !== undefined || tokenUsage.output !== undefined) {
    tokenUsage.total = (tokenUsage.input ?? 0) + (tokenUsage.output ?? 0);
  }

  // Real OpenAI Agents / Responses SDK shape.
  const inputDetails = record.input_tokens_details;
  if (
    typeof inputDetails === "object" &&
    inputDetails !== null &&
    !Array.isArray(inputDetails)
  ) {
    applyCachedAndReasoningFromDetails(
      tokenUsage,
      inputDetails as Record<string, unknown>,
    );
  }

  // Legacy / synthetic alias used by older fixtures.
  const details = record.details;
  if (typeof details === "object" && details !== null && !Array.isArray(details)) {
    applyCachedAndReasoningFromDetails(tokenUsage, details as Record<string, unknown>);
  }

  const outputDetails = record.output_tokens_details;
  if (
    typeof outputDetails === "object" &&
    outputDetails !== null &&
    !Array.isArray(outputDetails)
  ) {
    const nested = readFiniteNonNegative(
      (outputDetails as Record<string, unknown>).reasoning_tokens,
    );
    if (nested !== undefined && tokenUsage.reasoning === undefined) {
      tokenUsage.reasoning = nested;
    }
  }

  return Object.keys(tokenUsage).length > 0 ? tokenUsage : undefined;
}

// Read only numeric usage metadata. Do not retain the response or invoke accessors.
function usageField(value: unknown, key: string): unknown {
  if (value === null || typeof value !== "object") return undefined;
  try {
    if (Array.isArray(value)) return undefined;
    const item = Object.getOwnPropertyDescriptor(value, key);
    return item && "value" in item ? item.value : undefined;
  } catch {
    return undefined;
  }
}

function readSafeCount(value: unknown, key: string): number | undefined {
  const count = usageField(value, key);
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0
    ? count
    : undefined;
}

function responseTokenUsage(data: SpanData): PersistedTokenUsage | undefined {
  const source = usageField(usageField(data, "_response"), "usage");
  const input = readSafeCount(source, "input_tokens");
  const output = readSafeCount(source, "output_tokens");
  // Incomplete counts are not a reliable total. Never turn missing evidence into zero.
  if (input === undefined || output === undefined || !Number.isSafeInteger(input + output)) {
    return undefined;
  }
  const declared = usageField(source, "total_tokens");
  if (declared !== undefined && declared !== input + output) return undefined;
  const cached = readSafeCount(usageField(source, "input_tokens_details"), "cached_tokens");
  const reasoning = readSafeCount(
    usageField(source, "output_tokens_details"),
    "reasoning_tokens",
  );
  return summarizeUsage({
    input_tokens: input,
    output_tokens: output,
    input_tokens_details: {
      cached_tokens: cached !== undefined && cached <= input ? cached : undefined,
    },
    output_tokens_details: {
      reasoning_tokens: reasoning !== undefined && reasoning <= output ? reasoning : undefined,
    },
  });
}

function spanKind(type: SpanDataType): PersistedInspectEvent["kind"] {
  switch (type) {
    case "agent":
      return "AGENT";
    case "generation":
    case "response":
    case "transcription":
    case "speech":
      return "LLM";
    case "function":
    case "mcp_tools":
      return "TOOL";
    case "handoff":
    case "guardrail":
      return "DECISION";
    case "custom":
    case "speech_group":
      return "LOGIC";
    default:
      return "LOGIC";
  }
}

function spanName(data: SpanData): string {
  switch (data.type) {
    case "agent":
    case "function":
    case "custom":
    case "guardrail":
      return data.name;
    case "generation":
      return data.model ? `generation:${data.model}` : "generation";
    case "response":
      return data.response_id ? `response:${data.response_id}` : "response";
    case "handoff":
      return data.to_agent ? `handoff:${data.to_agent}` : "handoff";
    case "mcp_tools":
      return data.server ? `mcp-tools:${data.server}` : "mcp-tools";
    case "transcription":
      return data.model ? `transcription:${data.model}` : "transcription";
    case "speech":
      return data.model ? `speech:${data.model}` : "speech";
    case "speech_group":
      return "speech-group";
    default:
      return "openai-agents-span";
  }
}

function commonSpanAttributes(span: Span<SpanData>): Record<string, unknown> {
  return {
    legacyEvent: "step_started",
    stepId: span.spanId,
    stepType: mapSpanTypeToStepType(span.spanData.type),
    spanType: span.spanData.type,
    traceId: span.traceId,
    spanId: span.spanId,
    parentSpanId: span.parentId ?? undefined,
    traceMetadataKeyCount: countRecordKeys(span.traceMetadata),
  };
}

function specificSpanAttributes(data: SpanData): Record<string, unknown> {
  switch (data.type) {
    case "agent":
      return {
        agentName: data.name,
        handoffCount: data.handoffs?.length ?? 0,
        handoffNames: data.handoffs,
        toolCount: data.tools?.length ?? 0,
        toolNames: data.tools,
        outputType: data.output_type,
      };
    case "function":
      return {
        toolName: data.name,
        hasInput: data.input !== undefined,
        hasOutput: data.output !== undefined,
        inputSummary: summarizeUnknown(data.input),
        outputSummary: summarizeUnknown(data.output),
        mcpDataSummary: summarizeOptionalUnknown(data.mcp_data),
      };
    case "generation":
      return {
        model: data.model,
        modelConfigKeyCount: countRecordKeys(data.model_config),
        inputSummary: summarizeOptionalUnknown(data.input),
        outputSummary: summarizeOptionalUnknown(data.output),
        usageDetailsKeyCount: countRecordKeys(data.usage?.details),
      };
    case "response":
      return {
        responseId: data.response_id,
        inputSummary: summarizeOptionalUnknown(data._input),
        responseSummary: summarizeOptionalUnknown(data._response),
      };
    case "handoff":
      return {
        fromAgent: data.from_agent,
        toAgent: data.to_agent,
      };
    case "custom":
      return {
        customName: data.name,
        dataSummary: summarizeUnknown(data.data),
      };
    case "guardrail":
      return {
        guardrailName: data.name,
        triggered: data.triggered,
      };
    case "mcp_tools":
      return {
        server: data.server,
        toolCount: data.result?.length ?? 0,
        toolNames: data.result,
      };
    case "transcription":
      return {
        model: data.model,
        inputFormat: data.input.format,
        inputSummary: summarizeUnknown(data.input.data),
        outputSummary: summarizeOptionalUnknown(data.output),
        modelConfigKeyCount: countRecordKeys(data.model_config),
      };
    case "speech":
      return {
        model: data.model,
        inputSummary: summarizeOptionalUnknown(data.input),
        outputFormat: data.output.format,
        outputSummary: summarizeUnknown(data.output.data),
        modelConfigKeyCount: countRecordKeys(data.model_config),
      };
    case "speech_group":
      return {
        inputSummary: summarizeOptionalUnknown(data.input),
      };
    default:
      return {};
  }
}

function mapSpanTypeToStepType(type: SpanDataType): string {
  switch (type) {
    case "generation":
    case "response":
    case "transcription":
    case "speech":
      return "llm";
    case "function":
    case "mcp_tools":
      return "tool";
    case "handoff":
    case "guardrail":
      return "decision";
    case "agent":
      return "logic";
    case "custom":
    case "speech_group":
      return "custom";
    default:
      return "logic";
  }
}

function spanInputSummary(data: SpanData): unknown {
  switch (data.type) {
    case "generation":
      return summarizeOptionalUnknown(data.input);
    case "function":
      return summarizeUnknown(data.input);
    case "response":
      return summarizeOptionalUnknown(data._input);
    case "custom":
      return summarizeUnknown(data.data);
    case "transcription":
      return { format: data.input.format, ...summarizeUnknown(data.input.data) };
    case "speech":
    case "speech_group":
      return summarizeOptionalUnknown(data.input);
    default:
      return undefined;
  }
}

function spanOutputSummary(data: SpanData): unknown {
  switch (data.type) {
    case "generation":
      return summarizeOptionalUnknown(data.output);
    case "function":
      return summarizeUnknown(data.output);
    case "response":
      return summarizeOptionalUnknown(data._response);
    case "guardrail":
      return { triggered: data.triggered };
    case "mcp_tools":
      return { toolCount: data.result?.length ?? 0 };
    case "transcription":
      return summarizeOptionalUnknown(data.output);
    case "speech":
      return { format: data.output.format, ...summarizeUnknown(data.output.data) };
    default:
      return undefined;
  }
}

/**
 * Raw span fields eligible for bounded preview capture, keyed by the logical
 * preview name. Span types without a payload concept return `{}` so preview
 * mode does not report false "field unavailable" diagnostics for them.
 */
function spanPreviewSources(
  data: SpanData,
  phase: "start" | "end",
): Record<string, unknown> {
  const withPhase = (
    input: unknown,
    output: unknown,
  ): Record<string, unknown> =>
    phase === "start" ? { input } : { input, output };

  switch (data.type) {
    case "generation":
      return withPhase(data.input, data.output);
    case "function":
      return withPhase(data.input, data.output);
    case "response":
      return withPhase(data._input, data._response);
    case "transcription":
      return withPhase(data.input.data, data.output);
    case "speech":
      return withPhase(data.input, data.output.data);
    case "custom":
      return { input: data.data };
    case "speech_group":
      return { input: data.input };
    default:
      return {};
  }
}

function traceEventId(traceId: string): string {
  return `openai_agents_trace:${traceId}`;
}

function spanEventId(spanId: string): string {
  return `openai_agents_span:${spanId}`;
}

const INTERRUPT_LIFECYCLE = "abandoned-close";
const INTERRUPT_MESSAGE = "OpenAI Agents processor shut down before completion.";

async function withTimeout<T>(work: Promise<T>, timeoutMs?: number): Promise<T> {
  if (timeoutMs === undefined || !Number.isFinite(timeoutMs) || timeoutMs < 0) {
    return work;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("OpenAI Agents processor shutdown timed out."));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

class AgentInspectOpenAiAgentsTracingProcessor implements AgentInspectOpenAiAgentsProcessor {
  readonly installMode = "setTraceProcessors" as const;
  readonly localOnly = true as const;

  private readonly writer: TraceWriter | undefined;
  private readonly requestedCapture: AgentInspectOpenAiAgentsCaptureMode;
  private readonly preview: AdapterPreviewCapture;
  private readonly effectiveCapture: AgentInspectOpenAiAgentsCaptureMode;
  private readonly diagnostics: Omit<
    AgentInspectOpenAiAgentsDiagnostics,
    "capture"
  > = {
    writeFailures: 0,
    lifecycleWarnings: 0,
    flushFailures: 0,
    shutdownFailures: 0,
    runtimeMappingImplemented: true,
  };
  private readonly activeTraces = new Map<string, ActiveTrace>();
  private readonly activeSpans = new Map<string, ActiveSpan>();
  private closed = false;
  private inflight = 0;
  private shutdownPromise: Promise<void> | undefined;

  constructor(private readonly options: AgentInspectOpenAiAgentsOptions) {
    this.requestedCapture = options.capture ?? "metadata-only";
    this.preview = createAdapterPreviewCapture({
      capture: this.requestedCapture,
      redactionProfile: options.redactionProfile,
      maxPreviewChars: options.maxPreviewChars,
      onDiagnostic: options.onDiagnostic,
    });
    this.effectiveCapture = this.preview.capture;
    this.writer = options.writer ?? (options.traceDir ? fileWriter({ dir: options.traceDir }) : undefined);
    for (const key of [
      "options",
      "writer",
      "requestedCapture",
      "preview",
      "effectiveCapture",
      "diagnostics",
      "activeTraces",
      "activeSpans",
      "closed",
      "inflight",
      "shutdownPromise",
    ] as const) {
      Object.defineProperty(this, key, { enumerable: false });
    }
    this.recordCaptureOptionWarnings();
  }

  start(): void {
    // Local writer-backed processor has no export loop to start.
  }

  async onTraceStart(trace: Trace): Promise<void> {
    await this.handleLifecycle("onTraceStart", async () => {
      const startedAt = nowIso();
      const name = this.options.workflowName ?? trace.name ?? "openai-agents-run";
      const eventId = traceEventId(trace.traceId);
      this.activeTraces.set(trace.traceId, { eventId, startedAt, name });

      await this.write({
        schemaVersion: "0.2",
        eventId,
        runId: trace.traceId,
        kind: "RUN",
        name,
        status: "running",
        timestamp: startedAt,
        startedAt,
        confidence: "explicit",
        source: OPENAI_AGENTS_SOURCE,
        attributes: {
          legacyEvent: "run_started",
          installMode: this.installMode,
          capture: this.effectiveCapture,
          requestedCapture:
            this.requestedCapture === this.effectiveCapture
              ? undefined
              : this.requestedCapture,
          previewCaptureSupported: true,
          // Preview rows report the effective bound/profile, which the
          // `share` and `strict` profiles can lower below the request.
          redactionProfile: this.preview.previewEnabled
            ? this.preview.redactionProfile
            : this.options.redactionProfile,
          maxPreviewChars: this.preview.previewEnabled
            ? this.preview.maxPreviewChars
            : normalizeMaxPreviewChars(this.options.maxPreviewChars),
          groupId: trace.groupId ?? undefined,
          metadataKeyCount: countRecordKeys(trace.metadata),
        },
        trace: {
          traceId: trace.traceId,
        },
      });
    });
  }

  async onTraceEnd(trace: Trace): Promise<void> {
    await this.handleLifecycle("onTraceEnd", async () => {
      const active = this.activeTraces.get(trace.traceId);
      if (!active) {
        this.recordLifecycleWarning(
          `onTraceEnd ignored because trace ${trace.traceId} has no matching start callback.`,
        );
        return;
      }

      const endedAt = nowIso();
      await this.write({
        schemaVersion: "0.2",
        eventId: active.eventId,
        runId: trace.traceId,
        kind: "RUN",
        name: active.name,
        status: "ok",
        timestamp: endedAt,
        startedAt: active.startedAt,
        endedAt,
        durationMs: durationMs(active.startedAt, endedAt),
        confidence: "explicit",
        source: OPENAI_AGENTS_SOURCE,
        attributes: {
          legacyEvent: "run_completed",
          installMode: this.installMode,
          groupId: trace.groupId ?? undefined,
          metadataKeyCount: countRecordKeys(trace.metadata),
        },
        trace: {
          traceId: trace.traceId,
        },
      });
      this.activeTraces.delete(trace.traceId);
    });
  }

  async onSpanStart(span: Span<SpanData>): Promise<void> {
    await this.handleLifecycle("onSpanStart", async () => {
      const startedAt = span.startedAt ?? nowIso();
      const eventId = spanEventId(span.spanId);
      const parentId = this.resolveParentEventId(span);
      const kind = spanKind(span.spanData.type);
      const name = spanName(span.spanData);
      this.activeSpans.set(span.spanId, {
        eventId,
        runId: span.traceId,
        parentId,
        startedAt,
        name,
        kind,
      });

      await this.write({
        schemaVersion: "0.2",
        eventId,
        runId: span.traceId,
        parentId,
        kind,
        name,
        status: "running",
        timestamp: startedAt,
        startedAt,
        confidence: "explicit",
        source: OPENAI_AGENTS_SOURCE,
        attributes: {
          ...commonSpanAttributes(span),
          ...specificSpanAttributes(span.spanData),
          ...this.previewAttributes(span, "start"),
        },
        inputSummary: spanInputSummary(span.spanData),
        tokenUsage: summarizeUsage(
          span.spanData.type === "generation" ? span.spanData.usage : undefined,
        ),
        trace: {
          traceId: span.traceId,
          spanId: span.spanId,
          parentSpanId: span.parentId ?? undefined,
        },
      });
    });
  }

  async onSpanEnd(span: Span<SpanData>): Promise<void> {
    await this.handleLifecycle("onSpanEnd", async () => {
      const active = this.activeSpans.get(span.spanId);
      if (!active) {
        this.recordLifecycleWarning(
          `onSpanEnd ignored because span ${span.spanId} has no matching start callback.`,
        );
        return;
      }

      const endedAt = span.endedAt ?? nowIso();
      const error = summarizeError(span.error);
      await this.write({
        schemaVersion: "0.2",
        eventId: active.eventId,
        runId: active.runId,
        parentId: active.parentId,
        kind: active.kind,
        name: active.name,
        status: error ? "error" : "ok",
        timestamp: endedAt,
        startedAt: active.startedAt,
        endedAt,
        durationMs: durationMs(active.startedAt, endedAt),
        confidence: "explicit",
        source: OPENAI_AGENTS_SOURCE,
        attributes: {
          ...commonSpanAttributes(span),
          ...specificSpanAttributes(span.spanData),
          legacyEvent: "step_completed",
          errorDataSummary: summarizeOptionalUnknown(span.error?.data),
          ...this.previewAttributes(span, "end"),
        },
        inputSummary: spanInputSummary(span.spanData),
        outputSummary: spanOutputSummary(span.spanData),
        error,
        tokenUsage:
          span.spanData.type === "response"
            ? responseTokenUsage(span.spanData)
            : summarizeUsage(
                span.spanData.type === "generation" ? span.spanData.usage : undefined,
              ),
        trace: {
          traceId: span.traceId,
          spanId: span.spanId,
          parentSpanId: span.parentId ?? undefined,
        },
      });
      this.activeSpans.delete(span.spanId);
    });
  }

  async forceFlush(): Promise<void> {
    try {
      await this.writer?.flush?.();
    } catch (error) {
      this.diagnostics.flushFailures += 1;
      this.diagnostics.lastError = normalizeError(error);
    }
  }

  async shutdown(timeout?: number): Promise<void> {
    if (this.shutdownPromise) return this.shutdownPromise;
    this.shutdownPromise = this.shutdownOnce(timeout);
    return this.shutdownPromise;
  }

  getDiagnostics(): AgentInspectOpenAiAgentsDiagnostics {
    return { ...this.diagnostics, capture: this.preview.getDiagnostics() };
  }

  /** Bounded preview attributes for one span phase (empty unless enabled). */
  private previewAttributes(
    span: Span<SpanData>,
    phase: "start" | "end",
  ): Record<string, unknown> {
    if (!this.preview.previewEnabled) return {};
    return this.preview.applyPreviewFields(
      {},
      spanPreviewSources(span.spanData, phase),
    );
  }

  getWriterStats(): TraceWriterStats | undefined {
    return this.writer?.getStats?.();
  }

  private resolveParentEventId(span: Span<SpanData>): string | undefined {
    if (span.parentId) return spanEventId(span.parentId);
    return this.activeTraces.get(span.traceId)?.eventId;
  }

  private async shutdownOnce(timeout?: number): Promise<void> {
    this.closed = true;
    const deadline =
      timeout !== undefined && Number.isFinite(timeout) && timeout >= 0
        ? Date.now() + timeout
        : undefined;
    const remaining = (): number | undefined =>
      deadline === undefined ? undefined : Math.max(0, deadline - Date.now());

    try {
      await withTimeout(this.waitForInflight(), remaining());
      await this.settleAbandonedWork();
    } catch (error) {
      this.diagnostics.shutdownFailures += 1;
      this.diagnostics.lastError = normalizeError(error);
    }

    try {
      await withTimeout(Promise.resolve(this.writer?.flush?.()), remaining());
    } catch (error) {
      this.diagnostics.flushFailures += 1;
      this.diagnostics.lastError = normalizeError(error);
    }

    try {
      await withTimeout(Promise.resolve(this.writer?.close?.()), remaining());
    } catch (error) {
      this.diagnostics.shutdownFailures += 1;
      this.diagnostics.lastError = normalizeError(error);
    } finally {
      this.activeTraces.clear();
      this.activeSpans.clear();
    }
  }

  private async waitForInflight(): Promise<void> {
    while (this.inflight > 0) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  private async settleAbandonedWork(): Promise<void> {
    const endedAt = nowIso();
    for (const active of this.activeSpans.values()) {
      await this.write({
        schemaVersion: "0.2",
        eventId: active.eventId,
        runId: active.runId,
        parentId: active.parentId,
        kind: active.kind,
        name: active.name,
        status: "unknown",
        timestamp: endedAt,
        startedAt: active.startedAt,
        endedAt,
        durationMs: durationMs(active.startedAt, endedAt),
        confidence: "explicit",
        source: OPENAI_AGENTS_SOURCE,
        attributes: {
          legacyEvent: "step_completed",
          lifecycle: INTERRUPT_LIFECYCLE,
        },
        error: { message: INTERRUPT_MESSAGE },
      });
    }
    this.activeSpans.clear();

    for (const [traceId, active] of this.activeTraces) {
      await this.write({
        schemaVersion: "0.2",
        eventId: active.eventId,
        runId: traceId,
        kind: "RUN",
        name: active.name,
        status: "unknown",
        timestamp: endedAt,
        startedAt: active.startedAt,
        endedAt,
        durationMs: durationMs(active.startedAt, endedAt),
        confidence: "explicit",
        source: OPENAI_AGENTS_SOURCE,
        attributes: {
          legacyEvent: "run_completed",
          installMode: this.installMode,
          lifecycle: INTERRUPT_LIFECYCLE,
        },
        error: { message: INTERRUPT_MESSAGE },
        trace: {
          traceId,
        },
      });
    }
    this.activeTraces.clear();
  }

  private async handleLifecycle(
    callbackName: string,
    run: () => Promise<void>,
  ): Promise<void> {
    this.inflight += 1;
    try {
      if (this.closed) {
        this.recordLifecycleWarning(`${callbackName} ignored because processor is shut down.`);
        return;
      }
      await run();
    } catch (error) {
      this.recordLifecycleWarning(`${callbackName}: ${normalizeError(error)}`);
    } finally {
      this.inflight -= 1;
    }
  }

  private recordLifecycleWarning(message: string): void {
    this.diagnostics.lifecycleWarnings += 1;
    this.diagnostics.lastWarning = message;
  }

  private recordCaptureOptionWarnings(): void {
    if (this.effectiveCapture === "preview") return;

    const previewOnlyOptions: string[] = [];
    if (this.options.redactionProfile !== undefined) previewOnlyOptions.push("redactionProfile");
    if (this.options.maxPreviewChars !== undefined) previewOnlyOptions.push("maxPreviewChars");

    if (previewOnlyOptions.length > 0) {
      this.recordLifecycleWarning(
        `OpenAI Agents preview-only options have no effect in metadata-only capture: ${previewOnlyOptions.join(", ")}.`,
      );
    }
  }

  private async write(event: PersistedInspectEvent): Promise<void> {
    if (!this.writer) return;

    try {
      await this.writer.write(event);
    } catch (error) {
      this.diagnostics.writeFailures += 1;
      this.diagnostics.lastError = normalizeError(error);
    }
  }
}

/**
 * Create an AgentInspect OpenAI Agents JS tracing processor.
 *
 * @experimental Install the returned processor explicitly with replacement
 * semantics:
 *
 * ```ts
 * setTraceProcessors([agentInspectProcessor(options)]);
 * ```
 *
 * The processor does not call `setTraceProcessors()`, `addTraceProcessor()`,
 * OpenAI exporters, or network APIs on import or construction.
 */
export function agentInspectProcessor(
  options: AgentInspectOpenAiAgentsOptions = {},
): AgentInspectOpenAiAgentsProcessor {
  return new AgentInspectOpenAiAgentsTracingProcessor(options);
}

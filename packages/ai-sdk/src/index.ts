import { createRequire } from "node:module";

import { createAdapterPreviewCapture } from "agent-inspect/advanced";
import type {
  AdapterCaptureDiagnostics,
  AdapterDiagnosticListener,
  AdapterPreviewCapture,
  RedactionProfile,
} from "agent-inspect/advanced";
import type {
  PersistedInspectEvent,
  PersistedInspectError,
} from "agent-inspect/persisted";
import { fileWriter } from "agent-inspect/writers";
import type { TraceWriter, TraceWriterStats } from "agent-inspect/writers";

import { summarizeAiSdkUsage, type AiSdkUsage } from "./usage.js";

/**
 * Experimental capture mode for the AI SDK adapter.
 *
 * `metadata-only` is the default. `preview` persists bounded, redacted preview
 * attributes through the shared adapter capture helper.
 *
 * @experimental This package is part of the framework adapter train.
 */
export type AgentInspectAiSdkCaptureMode = "metadata-only" | "preview";

/**
 * Options for the experimental AI SDK telemetry integration.
 *
 * @experimental Callers must keep AI SDK telemetry configured with
 * `recordInputs: false` and `recordOutputs: false`.
 */
export interface AgentInspectAiSdkOptions {
  /**
   * Explicit local writer for runtime integration.
   */
  writer?: TraceWriter;

  /**
   * Convenience local trace directory for writer-owned persistence.
   */
  traceDir?: string;

  /**
   * Optional run name used by lifecycle mapping.
   */
  runName?: string;

  /**
   * Capture policy. Defaults to metadata-only.
   *
   * @experimental `preview` persists bounded, redacted prompt/message/output
   * previews. It never persists full content.
   */
  capture?: AgentInspectAiSdkCaptureMode;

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

export interface AgentInspectAiSdkDiagnostics {
  writeFailures: number;
  lifecycleWarnings: number;
  flushFailures: number;
  closeFailures: number;
  lastError?: string;
  lastWarning?: string;
  /** Shared preview-capture counters (`@experimental`). */
  capture: AdapterCaptureDiagnostics;
}

type AiSdkModelInfo = {
  provider?: string;
  modelId?: string;
};

type AiSdkToolCall = {
  toolCallId: string;
  toolName: string;
  input?: unknown;
  dynamic?: boolean;
  invalid?: boolean;
  providerExecuted?: boolean;
  providerMetadata?: unknown;
  toolMetadata?: unknown;
  error?: unknown;
};

type AiSdkStartEvent = {
  model?: AiSdkModelInfo;
  provider?: string;
  modelId?: string;
  functionId?: string;
  tools?: unknown;
  prompt?: unknown;
  messages?: unknown;
  metadata?: unknown;
};

type AiSdkStepStartEvent = {
  stepNumber: number;
  model?: AiSdkModelInfo;
  provider?: string;
  modelId?: string;
  functionId?: string;
  steps?: readonly unknown[];
  activeTools?: readonly unknown[];
  tools?: unknown;
  messages?: unknown;
  metadata?: unknown;
};

type AiSdkStepFinishEvent = {
  stepNumber: number;
  model?: AiSdkModelInfo;
  provider?: string;
  modelId?: string;
  functionId?: string;
  finishReason?: unknown;
  warnings?: readonly unknown[];
  content?: readonly unknown[];
  toolCalls?: readonly unknown[];
  toolResults?: readonly unknown[];
  response?: { id?: string; modelId?: string; timestamp?: Date };
  metadata?: unknown;
  text?: string;
  reasoning?: readonly unknown[];
  files?: readonly unknown[];
  sources?: readonly unknown[];
  usage?: unknown;
};

type AiSdkToolStartEvent = {
  stepNumber?: number;
  model?: AiSdkModelInfo;
  functionId?: string;
  toolCall: AiSdkToolCall;
  messages?: unknown;
  metadata?: unknown;
};

type AiSdkToolFinishEvent = AiSdkToolStartEvent & {
  durationMs?: number;
  success?: boolean;
  output?: unknown;
  error?: unknown;
  toolOutput?: { type?: string; output?: unknown; error?: unknown };
  toolExecutionMs?: number;
};

type AiSdkFinishEvent = {
  model?: AiSdkModelInfo;
  provider?: string;
  modelId?: string;
  functionId?: string;
  finishReason?: unknown;
  steps?: readonly unknown[];
  warnings?: readonly unknown[];
  toolCalls?: readonly unknown[];
  toolResults?: readonly unknown[];
  metadata?: unknown;
  text?: string;
  content?: readonly unknown[];
  reasoning?: readonly unknown[];
  files?: readonly unknown[];
  sources?: readonly unknown[];
  usage?: unknown;
  totalUsage?: unknown;
};

type AiSdkAbortEvent = {
  callId?: string;
  steps?: readonly unknown[];
  reason?: unknown;
};

/** AI SDK 7 sends several operation types through the same telemetry callbacks. */
type AiSdkV7FinishEvent = Omit<AiSdkFinishEvent, "reasoning"> & {
  reasoning?: readonly unknown[] | string;
};

export interface AgentInspectAiSdkIntegration {
  onStart?(event: AiSdkStartEvent): PromiseLike<void> | void;
  onStepStart?(event: AiSdkStepStartEvent): PromiseLike<void> | void;
  onStepFinish?(event: AiSdkStepFinishEvent): PromiseLike<void> | void;
  onStepEnd?(event: AiSdkStepFinishEvent): PromiseLike<void> | void;
  onToolCallStart?(event: AiSdkToolStartEvent): PromiseLike<void> | void;
  onToolCallFinish?(event: AiSdkToolFinishEvent): PromiseLike<void> | void;
  onToolExecutionStart?(event: AiSdkToolStartEvent): PromiseLike<void> | void;
  onToolExecutionEnd?(event: AiSdkToolFinishEvent): PromiseLike<void> | void;
  onFinish?(event: AiSdkFinishEvent): PromiseLike<void> | void;
  onEnd?(event: AiSdkV7FinishEvent): PromiseLike<void> | void;
  onAbort?(event: AiSdkAbortEvent): PromiseLike<void> | void;
  onError?(event: unknown): PromiseLike<void> | void;
  getDiagnostics(): AgentInspectAiSdkDiagnostics;
  getWriterStats(): TraceWriterStats | undefined;
  flush(): Promise<void>;
  close(): Promise<void>;
}

interface ActiveStep {
  eventId: string;
  parentId: string;
  startedAt: string;
}

interface ActiveTool {
  eventId: string;
  parentId: string;
  startedAt: string;
  toolName: string;
}

interface ActiveRun {
  runId: string;
  eventId: string;
  name: string;
  startedAt: string;
  model?: AiSdkModelInfo;
  steps: Map<number, ActiveStep>;
  tools: Map<string, ActiveTool>;
}

const AI_SDK_SOURCE = {
  type: "ai-sdk",
  name: "@agent-inspect/ai-sdk",
  version: "experimental",
} as const;

function nowIso(): string {
  return new Date().toISOString();
}

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function normalizeError(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== "") {
    return error.message;
  }
  if (typeof error === "string" && error.trim() !== "") {
    return error;
  }
  return "Unknown AI SDK integration error";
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

function summarizeError(error: unknown): PersistedInspectError {
  if (error instanceof Error) {
    return {
      name: error.name || "Error",
      message: error.message,
    };
  }
  if (typeof error === "string") {
    return {
      message: error,
    };
  }
  return {
    message: "Unknown AI SDK tool error",
  };
}

function summarizeModel(model: AiSdkModelInfo | undefined): Record<string, unknown> {
  return {
    provider: model?.provider,
    modelId: model?.modelId,
  };
}

function modelFrom(event: {
  model?: AiSdkModelInfo;
  provider?: string;
  modelId?: string;
}): AiSdkModelInfo | undefined {
  if (event.model?.provider || event.model?.modelId) return event.model;
  if (event.provider || event.modelId) {
    return { provider: event.provider, modelId: event.modelId };
  }
  return event.model;
}

function arrayLength(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function textLength(value: unknown): number {
  return typeof value === "string" ? value.length : 0;
}

function usageFrom(value: unknown): AiSdkUsage | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  return value as AiSdkUsage;
}

function summarizeFinishReason(
  finishReason: unknown,
): { finishReason?: string; rawFinishReason?: string } {
  if (typeof finishReason === "string") {
    return { finishReason };
  }
  if (typeof finishReason !== "object" || finishReason === null) {
    return {};
  }

  const value = finishReason as { unified?: unknown; raw?: unknown };
  return {
    finishReason: typeof value.unified === "string" ? value.unified : undefined,
    rawFinishReason: typeof value.raw === "string" ? value.raw : undefined,
  };
}

const ERROR_FINISH_MESSAGE = "AI SDK reported an error finish.";

function completionFromFinishReason(finishReason: unknown): {
  finish: { finishReason?: string; rawFinishReason?: string };
  status: "ok" | "error";
  error?: PersistedInspectError;
} {
  const finish = summarizeFinishReason(finishReason);
  if (finish.finishReason === "error") {
    return {
      finish,
      status: "error",
      error: { message: ERROR_FINISH_MESSAGE },
    };
  }
  return { finish, status: "ok" };
}

class AgentInspectAiSdkTelemetryIntegration {
  private readonly writer: TraceWriter | undefined;
  private readonly requestedCapture: AgentInspectAiSdkCaptureMode;
  private readonly preview: AdapterPreviewCapture;
  private readonly effectiveCapture: AgentInspectAiSdkCaptureMode;
  private readonly diagnostics: Omit<AgentInspectAiSdkDiagnostics, "capture"> = {
    writeFailures: 0,
    lifecycleWarnings: 0,
    flushFailures: 0,
    closeFailures: 0,
  };
  private activeRun: ActiveRun | undefined;
  private suspendedReason: string | undefined;

  constructor(private readonly options: AgentInspectAiSdkOptions) {
    this.requestedCapture = options.capture ?? "metadata-only";
    this.preview = createAdapterPreviewCapture({
      capture: this.requestedCapture,
      redactionProfile: options.redactionProfile,
      maxPreviewChars: options.maxPreviewChars,
      onDiagnostic: options.onDiagnostic,
    });
    this.effectiveCapture = this.preview.capture;
    this.writer = options.writer ?? (options.traceDir ? fileWriter({ dir: options.traceDir }) : undefined);
    this.recordCaptureOptionWarnings();
  }

  getDiagnostics(): AgentInspectAiSdkDiagnostics {
    return { ...this.diagnostics, capture: this.preview.getDiagnostics() };
  }

  /** Bounded preview attributes for one lifecycle event (empty unless enabled). */
  private previewAttributes(
    fields: Record<string, unknown>,
  ): Record<string, unknown> {
    return this.preview.applyPreviewFields({}, fields);
  }

  /**
   * AI SDK 6 audit (6.29.3): callbacks do not expose a stable run/step UUID on
   * all lifecycle hooks (only `toolCallId` is stable). Overlapping generations
   * therefore cannot be multiplexed safely — abandon and terminalize instead.
   */
  private async terminalizeActiveRun(
    reason: "abandoned-overlap" | "abandoned-close" | "aborted" | "error",
  ): Promise<void> {
    const run = this.activeRun;
    if (!run) return;
    const endedAt = nowIso();
    const status =
      reason === "abandoned-close" ? "unknown" : "error";

    for (const tool of run.tools.values()) {
      await this.write({
        schemaVersion: "0.2",
        eventId: tool.eventId,
        runId: run.runId,
        parentId: tool.parentId,
        kind: "TOOL",
        name: tool.toolName,
        status,
        timestamp: endedAt,
        startedAt: tool.startedAt,
        endedAt,
        durationMs: durationMs(tool.startedAt, endedAt),
        confidence: "explicit",
        source: AI_SDK_SOURCE,
        attributes: {
          legacyEvent: "step_completed",
          lifecycle: reason,
          toolName: tool.toolName,
        },
      });
    }

    for (const [stepNumber, step] of run.steps.entries()) {
      await this.write({
        schemaVersion: "0.2",
        eventId: step.eventId,
        runId: run.runId,
        parentId: step.parentId,
        kind: "LLM",
        name: `ai-sdk-step-${stepNumber}`,
        status,
        timestamp: endedAt,
        startedAt: step.startedAt,
        endedAt,
        durationMs: durationMs(step.startedAt, endedAt),
        confidence: "explicit",
        source: AI_SDK_SOURCE,
        attributes: {
          legacyEvent: "step_completed",
          lifecycle: reason,
          stepNumber,
        },
      });
    }

    await this.write({
      schemaVersion: "0.2",
      eventId: run.eventId,
      runId: run.runId,
      kind: "RUN",
      name: run.name,
      status,
      timestamp: endedAt,
      startedAt: run.startedAt,
      endedAt,
      durationMs: durationMs(run.startedAt, endedAt),
      confidence: "explicit",
      source: AI_SDK_SOURCE,
      attributes: {
        legacyEvent: "run_completed",
        lifecycle: reason,
        ...summarizeModel(run.model),
      },
    });

    run.steps.clear();
    run.tools.clear();
    this.activeRun = undefined;
  }

  async onStart(event: AiSdkStartEvent): Promise<void> {
    await this.handleLifecycle("onStart", async () => {
      if (this.activeRun || this.suspendedReason) {
        if (this.activeRun) {
          await this.terminalizeActiveRun("abandoned-overlap");
        }
        this.suspendedReason =
          "Overlapping AI SDK generation ignored; create one agentInspect() integration per concurrent generation.";
        this.recordLifecycleWarning(this.suspendedReason);
        return;
      }

      const startedAt = nowIso();
      const runId = createId("ai_sdk_run");
      const eventId = createId("event");
      const model = modelFrom(event);
      const name =
        this.options.runName ??
        event.functionId ??
        model?.modelId ??
        "ai-sdk-generation";

      this.activeRun = {
        runId,
        eventId,
        name,
        startedAt,
        model,
        steps: new Map(),
        tools: new Map(),
      };

      await this.write({
        schemaVersion: "0.2",
        eventId,
        runId,
        kind: "RUN",
        name,
        status: "running",
        timestamp: startedAt,
        startedAt,
        confidence: "explicit",
        source: AI_SDK_SOURCE,
        attributes: {
          legacyEvent: "run_started",
          ...summarizeModel(model),
          functionId: event.functionId,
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
          recordInputsRequired: false,
          recordOutputsRequired: false,
          toolCount: countRecordKeys(event.tools),
          hasPrompt: event.prompt !== undefined,
          hasMessages: event.messages !== undefined,
          metadataKeyCount: countRecordKeys(event.metadata),
          ...this.previewAttributes({
            input: event.prompt ?? event.messages,
          }),
        },
      });
    });
  }

  async onStepStart(event: AiSdkStepStartEvent): Promise<void> {
    await this.handleLifecycle("onStepStart", async () => {
      const run = this.getActiveRun("onStepStart");
      if (!run) return;
      const startedAt = nowIso();
      const stepEventId = createId("event");
      run.steps.set(event.stepNumber, {
        eventId: stepEventId,
        parentId: run.eventId,
        startedAt,
      });

      await this.write({
        schemaVersion: "0.2",
        eventId: stepEventId,
        runId: run.runId,
        parentId: run.eventId,
        kind: "LLM",
        name: `ai-sdk-step-${event.stepNumber}`,
        status: "running",
        timestamp: startedAt,
        startedAt,
        confidence: "explicit",
        source: AI_SDK_SOURCE,
        attributes: {
          legacyEvent: "step_started",
          stepId: stepEventId,
          ...summarizeModel(modelFrom(event) ?? run.model),
          functionId: event.functionId,
          stepNumber: event.stepNumber,
          priorStepCount: arrayLength(event.steps),
          activeToolCount: event.activeTools?.length,
          toolCount: countRecordKeys(event.tools),
          messageCount: arrayLength(event.messages),
          metadataKeyCount: countRecordKeys(event.metadata),
          ...this.previewAttributes({ input: event.messages }),
        },
      });
    });
  }

  async onStepFinish(event: AiSdkStepFinishEvent): Promise<void> {
    await this.handleLifecycle("onStepFinish", async () => {
      const run = this.getActiveRun("onStepFinish");
      if (!run) return;
      const endedAt = nowIso();
      const activeStep = run.steps.get(event.stepNumber);
      if (!activeStep) {
        this.recordLifecycleWarning(
          `onStepFinish ignored because step ${event.stepNumber} has no matching start callback.`,
        );
        return;
      }

      const completion = completionFromFinishReason(event.finishReason);
      await this.write({
        schemaVersion: "0.2",
        eventId: activeStep.eventId,
        runId: run.runId,
        parentId: activeStep.parentId,
        kind: "LLM",
        name: `ai-sdk-step-${event.stepNumber}`,
        status: completion.status,
        timestamp: endedAt,
        startedAt: activeStep.startedAt,
        endedAt,
        durationMs: durationMs(activeStep.startedAt, endedAt),
        confidence: "explicit",
        source: AI_SDK_SOURCE,
        attributes: {
          legacyEvent: "step_completed",
          stepId: activeStep.eventId,
          ...summarizeModel(modelFrom(event) ?? run.model),
          functionId: event.functionId,
          stepNumber: event.stepNumber,
          ...completion.finish,
          warningCount: event.warnings?.length ?? 0,
          contentPartCount: arrayLength(event.content),
          toolCallCount: arrayLength(event.toolCalls),
          toolResultCount: arrayLength(event.toolResults),
          responseId: event.response?.id,
          responseModelId: event.response?.modelId,
          responseTimestamp: event.response?.timestamp?.toISOString(),
          metadataKeyCount: countRecordKeys(event.metadata),
          ...this.previewAttributes({ output: event.text }),
        },
        tokenUsage: summarizeAiSdkUsage(usageFrom(event.usage)),
        outputSummary: {
          contentPartCount: arrayLength(event.content),
          textLength: textLength(event.text),
          reasoningPartCount: arrayLength(event.reasoning),
          fileCount: arrayLength(event.files),
          sourceCount: arrayLength(event.sources),
        },
        ...(completion.error ? { error: completion.error } : {}),
      });
      // Drop finished steps so overlap/close terminalization only touches open rows.
      run.steps.delete(event.stepNumber);
    });
  }

  async onStepEnd(event: AiSdkStepFinishEvent): Promise<void> {
    await this.onStepFinish(event);
  }

  async onToolCallStart(event: AiSdkToolStartEvent): Promise<void> {
    await this.handleLifecycle("onToolCallStart", async () => {
      const run = this.getActiveRun("onToolCallStart");
      if (!run) return;
      const startedAt = nowIso();
      const eventId = createId("event");
      const toolCall = event.toolCall;
      const step = event.stepNumber === undefined ? undefined : run.steps.get(event.stepNumber);
      const parentId = step?.eventId ?? run.eventId;
      if (event.stepNumber === undefined || !step) {
        this.recordLifecycleWarning(
          "onToolCallStart attached tool to run because the AI SDK callback did not expose a matching active step.",
        );
      }
      run.tools.set(toolCall.toolCallId, {
        eventId,
        parentId,
        startedAt,
        toolName: toolCall.toolName,
      });

      await this.write({
        schemaVersion: "0.2",
        eventId,
        runId: run.runId,
        parentId,
        kind: "TOOL",
        name: toolCall.toolName,
        status: "running",
        timestamp: startedAt,
        startedAt,
        confidence: "explicit",
        source: AI_SDK_SOURCE,
        attributes: {
          legacyEvent: "step_started",
          stepId: eventId,
          ...summarizeModel(event.model ?? run.model),
          functionId: event.functionId,
          stepNumber: event.stepNumber,
          toolCallId: toolCall.toolCallId,
          toolName: toolCall.toolName,
          dynamic: toolCall.dynamic === true,
          invalid: toolCall.invalid === true,
          providerExecuted: toolCall.providerExecuted === true,
          messageCount: arrayLength(event.messages),
          metadataKeyCount: countRecordKeys(event.metadata),
          providerMetadataKeyCount: countRecordKeys(toolCall.providerMetadata),
          toolMetadataKeyCount: countRecordKeys(toolCall.toolMetadata),
          ...this.previewAttributes({ input: toolCall.input }),
        },
        inputSummary: summarizeUnknown(toolCall.input),
        error: toolCall.invalid ? summarizeError(toolCall.error) : undefined,
      });
    });
  }

  async onToolExecutionStart(event: AiSdkToolStartEvent): Promise<void> {
    await this.onToolCallStart(event);
  }

  async onToolCallFinish(event: AiSdkToolFinishEvent): Promise<void> {
    await this.handleLifecycle("onToolCallFinish", async () => {
      const run = this.getActiveRun("onToolCallFinish");
      if (!run) return;
      const endedAt = nowIso();
      const toolCall = event.toolCall;
      const activeTool = run.tools.get(toolCall.toolCallId);
      if (!activeTool) {
        this.recordLifecycleWarning(
          `onToolCallFinish ignored because tool call ${toolCall.toolCallId} has no matching start callback.`,
        );
        return;
      }

      const success =
        event.success === true || event.toolOutput?.type === "tool-result";
      const output = event.output ?? event.toolOutput?.output;
      const error = event.error ?? event.toolOutput?.error;
      const duration = event.durationMs ?? event.toolExecutionMs;

      await this.write({
        schemaVersion: "0.2",
        eventId: activeTool.eventId,
        runId: run.runId,
        parentId: activeTool.parentId,
        kind: "TOOL",
        name: activeTool.toolName,
        status: success ? "ok" : "error",
        timestamp: endedAt,
        startedAt: activeTool.startedAt,
        endedAt,
        durationMs: duration,
        confidence: "explicit",
        source: AI_SDK_SOURCE,
        attributes: {
          legacyEvent: "step_completed",
          stepId: activeTool.eventId,
          ...summarizeModel(event.model ?? run.model),
          functionId: event.functionId,
          stepNumber: event.stepNumber,
          toolCallId: toolCall.toolCallId,
          toolName: toolCall.toolName,
          dynamic: toolCall.dynamic === true,
          invalid: toolCall.invalid === true,
          providerExecuted: toolCall.providerExecuted === true,
          messageCount: arrayLength(event.messages),
          metadataKeyCount: countRecordKeys(event.metadata),
          providerMetadataKeyCount: countRecordKeys(toolCall.providerMetadata),
          toolMetadataKeyCount: countRecordKeys(toolCall.toolMetadata),
          ...this.previewAttributes({
            input: toolCall.input,
            ...(success ? { output } : {}),
          }),
        },
        outputSummary: success ? summarizeUnknown(output) : undefined,
        error: success ? undefined : summarizeError(error),
      });
      // Drop finished tools so overlap/close terminalization only touches open rows.
      run.tools.delete(toolCall.toolCallId);
    });
  }

  async onToolExecutionEnd(event: AiSdkToolFinishEvent): Promise<void> {
    await this.onToolCallFinish(event);
  }

  async onFinish(event: AiSdkFinishEvent): Promise<void> {
    await this.handleLifecycle("onFinish", async () => {
      if (this.suspendedReason) {
        this.suspendedReason = undefined;
        return;
      }
      const run = this.getActiveRun("onFinish");
      if (!run) return;
      const endedAt = nowIso();

      const completion = completionFromFinishReason(event.finishReason);
      await this.write({
        schemaVersion: "0.2",
        eventId: run.eventId,
        runId: run.runId,
        kind: "RUN",
        name: run.name,
        status: completion.status,
        timestamp: endedAt,
        startedAt: run.startedAt,
        endedAt,
        durationMs: durationMs(run.startedAt, endedAt),
        confidence: "explicit",
        source: AI_SDK_SOURCE,
        attributes: {
          legacyEvent: "run_completed",
          ...summarizeModel(modelFrom(event) ?? run.model),
          functionId: event.functionId,
          ...completion.finish,
          stepCount: arrayLength(event.steps),
          warningCount: event.warnings?.length ?? 0,
          toolCallCount: arrayLength(event.toolCalls),
          toolResultCount: arrayLength(event.toolResults),
          metadataKeyCount: countRecordKeys(event.metadata),
          ...this.previewAttributes({ output: event.text }),
        },
        tokenUsage: summarizeAiSdkUsage(usageFrom(event.totalUsage ?? event.usage)),
        outputSummary: {
          contentPartCount: arrayLength(event.content),
          textLength: textLength(event.text),
          reasoningPartCount: arrayLength(event.reasoning),
          fileCount: arrayLength(event.files),
          sourceCount: arrayLength(event.sources),
        },
        ...(completion.error ? { error: completion.error } : {}),
      });

      this.activeRun = undefined;
    });
  }

  async onEnd(event: AiSdkV7FinishEvent): Promise<void> {
    await this.onFinish({
      ...event,
      reasoning: typeof event.reasoning === "string" ? [event.reasoning] : event.reasoning,
    });
  }

  async onAbort(_event: AiSdkAbortEvent): Promise<void> {
    await this.handleLifecycle("onAbort", async () => {
      if (this.suspendedReason) {
        this.suspendedReason = undefined;
        return;
      }
      await this.terminalizeActiveRun("aborted");
    });
  }

  async onError(_event: unknown): Promise<void> {
    await this.handleLifecycle("onError", async () => {
      if (this.suspendedReason) {
        this.suspendedReason = undefined;
        return;
      }
      await this.terminalizeActiveRun("error");
    });
  }

  getWriterStats(): TraceWriterStats | undefined {
    return this.writer?.getStats?.();
  }

  async flush(): Promise<void> {
    try {
      await this.writer?.flush?.();
    } catch (error) {
      this.diagnostics.flushFailures += 1;
      this.diagnostics.lastError = normalizeError(error);
    }
  }

  async close(): Promise<void> {
    try {
      if (this.activeRun) {
        await this.terminalizeActiveRun("abandoned-close");
      }
      await this.writer?.close?.();
    } catch (error) {
      this.diagnostics.closeFailures += 1;
      this.diagnostics.lastError = normalizeError(error);
    } finally {
      this.activeRun = undefined;
      this.suspendedReason = undefined;
    }
  }

  private getActiveRun(callbackName: string): ActiveRun | undefined {
    if (this.suspendedReason) {
      this.recordLifecycleWarning(
        `${callbackName} ignored while integration is suspended: ${this.suspendedReason}`,
      );
      return undefined;
    }
    if (this.activeRun) return this.activeRun;

    this.recordLifecycleWarning(
      `${callbackName} ignored because no active AI SDK generation was started.`,
    );
    return undefined;
  }

  private async handleLifecycle(
    callbackName: string,
    run: () => Promise<void>,
  ): Promise<void> {
    try {
      await run();
    } catch (error) {
      this.recordLifecycleWarning(`${callbackName}: ${normalizeError(error)}`);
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
        `AI SDK preview-only options have no effect in metadata-only capture: ${previewOnlyOptions.join(", ")}.`,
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
 * Create an AgentInspect telemetry integration for the Vercel AI SDK.
 *
 * @experimental The adapter maps generation, LLM step, and tool lifecycle
 * events. Capture is metadata-only by default; `capture: "preview"` adds
 * bounded, redacted preview attributes. Keep AI SDK telemetry configured with
 * `recordInputs: false` and `recordOutputs: false`.
 */
function detectAiSdkGeneration(): "v6" | "v7" {
  try {
    const require = createRequire(import.meta.url);
    try {
      const pkg = require("ai/package.json") as { version?: string };
      const major = Number.parseInt(String(pkg.version ?? "").split(".")[0] ?? "0", 10);
      if (Number.isFinite(major) && major > 0) {
        return major >= 7 ? "v7" : "v6";
      }
    } catch {
      // Some installs may hide package.json; fall through to export detection.
    }
    const ai = require("ai") as { bindTelemetryIntegration?: unknown };
    // AI SDK 7 removed bindTelemetryIntegration; keep 6.x callback names otherwise.
    return typeof ai.bindTelemetryIntegration === "function" ? "v6" : "v7";
  } catch {
    return "v6";
  }
}

export function agentInspect(
  options: AgentInspectAiSdkOptions = {},
): AgentInspectAiSdkIntegration {
  const integration = new AgentInspectAiSdkTelemetryIntegration(options);
  const helpers = {
    getDiagnostics: () => integration.getDiagnostics(),
    getWriterStats: () => integration.getWriterStats(),
    flush: () => integration.flush(),
    close: () => integration.close(),
  };

  if (detectAiSdkGeneration() === "v7") {
    return {
      onStart: integration.onStart.bind(integration),
      onStepStart: integration.onStepStart.bind(integration),
      onStepEnd: integration.onStepEnd.bind(integration),
      onToolExecutionStart: integration.onToolExecutionStart.bind(integration),
      onToolExecutionEnd: integration.onToolExecutionEnd.bind(integration),
      onEnd: integration.onEnd.bind(integration),
      onAbort: integration.onAbort.bind(integration),
      onError: integration.onError.bind(integration),
      ...helpers,
    };
  }

  return {
    onStart: integration.onStart.bind(integration),
    onStepStart: integration.onStepStart.bind(integration),
    onToolCallStart: integration.onToolCallStart.bind(integration),
    onToolCallFinish: integration.onToolCallFinish.bind(integration),
    onStepFinish: integration.onStepFinish.bind(integration),
    onFinish: integration.onFinish.bind(integration),
    ...helpers,
  };
}

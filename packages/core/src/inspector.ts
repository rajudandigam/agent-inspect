import { createInspectorRuntime } from "./inspector-runtime.js";
import type { InspectorRuntime } from "./inspector-runtime.js";
import type { InspectKind } from "./types/inspect-event.js";
import type {
  PersistedInspectError,
  PersistedInspectEvent,
} from "./types/persisted-inspect-event.js";
import type { RedactionProfile, StepMetadata, StepType } from "./types.js";
import {
  normalizeObserveOutcomeInput,
  type ObserveOutcomeOptions,
} from "./outcomes/index.js";
import {
  preparePersistedInspectEventForWrite,
  resolveTraceSafetyOptions,
  type TraceSafetyOptions,
} from "./trace-event-safety.js";
import type { TraceWriter } from "./writers/index.js";
import {
  createRunId,
  createStepId,
  getDefaultTraceDir,
  truncateName,
  warn,
} from "./utils.js";

const INSPECTOR_PERSISTED_SCHEMA_VERSION =
  "1.0" satisfies PersistedInspectEvent["schemaVersion"];

export interface InspectorCaptureOptions {
  onSuccess?: "none" | "metadata-only";
  onError?: "none" | "metadata-only";
}

export interface CreateInspectorOptions {
  enabled?: boolean;
  writer?: TraceWriter;
  /**
   * Context metadata only. Does not configure writer output; use
   * `fileWriter({ dir })` or another explicit writer for persistence paths.
   *
   * @experimental
   */
  traceDir?: string;
  /**
   * Context metadata only for compatibility with existing terminal helpers.
   * `createInspector()` does not print lifecycle output.
   *
   * @experimental
   */
  silent?: boolean;
  metadata?: Record<string, unknown>;
  redactionProfile?: RedactionProfile;
  /**
   * Metadata-only summaries for persisted run/step completion rows.
   * This never stores raw return values, prompts, outputs, or thrown objects.
   *
   * @experimental
   */
  capture?: InspectorCaptureOptions;
  traceSafety?: TraceSafetyOptions;
}

export interface InspectorRunOptions {
  runId?: string;
  traceDir?: string;
  silent?: boolean;
  metadata?: Record<string, unknown>;
}

export interface InspectorStepOptions {
  type?: StepType;
  metadata?: StepMetadata;
}

export type InspectorObserveOptions = InspectorStepOptions;

export interface Inspector {
  /**
   * Low-level runtime access is retained for v1.6 compatibility. Prefer
   * `getDiagnostics()` unless you need advanced runtime context primitives.
   *
   * @experimental
   */
  readonly runtime: InspectorRuntime;
  run<T>(
    name: string,
    fn: () => T | Promise<T>,
    options?: InspectorRunOptions,
  ): Promise<T>;
  step<T>(
    name: string,
    fn: () => T | Promise<T>,
    options?: InspectorStepOptions,
  ): Promise<T>;
  tool<T>(
    name: string,
    fn: () => T | Promise<T>,
    options?: InspectorStepOptions,
  ): Promise<T>;
  llm<T>(
    name: string,
    fn: () => T | Promise<T>,
    options?: InspectorStepOptions,
  ): Promise<T>;
  observe<TFunction extends (...args: any[]) => any>(
    name: string,
    fn: TFunction,
    options?: InspectorObserveOptions,
  ): (...args: Parameters<TFunction>) => Promise<Awaited<ReturnType<TFunction>>>;
  observeOutcome(name: string, options: ObserveOutcomeOptions): Promise<void>;
  getDiagnostics(): ReturnType<InspectorRuntime["getDiagnostics"]>;
  flush(): Promise<void>;
  close(): Promise<void>;
}

function normalizeName(name: unknown, fallback: string): string {
  if (typeof name !== "string" || name.trim() === "") return fallback;
  return truncateName(name.trim(), 100);
}

function nowIso(): string {
  return new Date().toISOString();
}

function durationMs(startedAt: string, endedAt: string): number {
  return Math.max(0, Date.parse(endedAt) - Date.parse(startedAt));
}

function mergeMetadata(
  base: Record<string, unknown> | undefined,
  override: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (base === undefined && override === undefined) return undefined;
  return {
    ...(base ?? {}),
    ...(override ?? {}),
  };
}

const SAFE_ERROR_CODE_MAX_LENGTH = 128;
const SAFE_ERROR_CODE_PATTERN = /^[A-Za-z0-9_.:-]+$/;

/**
 * Normalize a thrown error's `code` or `status` into a bounded safe string.
 * Accepts finite numbers (e.g. HTTP 404) and short alphanumeric codes.
 * Omits objects, arrays, multiline/oversized values, and arbitrary properties.
 */
function toSafeErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const record = error as Record<string, unknown>;
  const raw = record.code !== undefined ? record.code : record.status;
  let candidate: string | undefined;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    candidate = String(raw);
  } else if (typeof raw === "string") {
    candidate = raw.trim();
  }
  if (
    candidate === undefined ||
    candidate.length === 0 ||
    candidate.length > SAFE_ERROR_CODE_MAX_LENGTH ||
    !SAFE_ERROR_CODE_PATTERN.test(candidate)
  ) {
    return undefined;
  }
  return candidate;
}

function toPersistedError(error: unknown): PersistedInspectError {
  if (error instanceof Error) {
    const persisted: PersistedInspectError = {
      name: error.name,
      message: error.message,
    };
    const code = toSafeErrorCode(error);
    if (code !== undefined) {
      persisted.code = code;
    }
    return persisted;
  }
  if (typeof error === "string") {
    return { message: error };
  }
  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    const message =
      typeof record.message === "string" && record.message.length > 0
        ? record.message
        : "Unknown error";
    const persisted: PersistedInspectError = { message };
    if (typeof record.name === "string" && record.name.length > 0) {
      persisted.name = record.name;
    }
    const code = toSafeErrorCode(error);
    if (code !== undefined) {
      persisted.code = code;
    }
    return persisted;
  }
  return { message: "Unknown error" };
}

function summarizeValue(value: unknown): Record<string, unknown> {
  if (value === null) return { type: "null" };
  if (Array.isArray(value)) return { type: "array", length: value.length };

  if (typeof value === "string") return { type: "string", length: value.length };
  if (typeof value === "number") {
    return { type: "number", finite: Number.isFinite(value) };
  }
  if (typeof value === "bigint") return { type: "bigint" };
  if (typeof value === "boolean") return { type: "boolean" };
  if (typeof value === "undefined") return { type: "undefined" };
  if (typeof value === "symbol") return { type: "symbol" };
  if (typeof value === "function") {
    return { type: "function", name: value.name || undefined };
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    let keyCount: number | undefined;
    try {
      keyCount = Object.keys(record).length;
    } catch {
      keyCount = undefined;
    }
    return {
      type: "object",
      constructorName: value?.constructor?.name,
      ...(keyCount !== undefined ? { keyCount } : {}),
    };
  }
  return { type: typeof value };
}

function summarizeCapturedError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return { type: "error", name: error.name };
  }
  return summarizeValue(error);
}

function stepTypeToKind(type: StepType): InspectKind {
  switch (type) {
    case "llm":
      return "LLM";
    case "tool":
      return "TOOL";
    case "decision":
      return "DECISION";
    case "run":
      return "RUN";
    default:
      return "LOGIC";
  }
}

/** Warning shown when `traceDir` is passed to `createInspector` without a writer. */
const TRACE_DIR_WITHOUT_WRITER_WARNING =
  'createInspector: traceDir alone does not write trace files. Pass writer: fileWriter({ dir }) using fileWriter from "agent-inspect/writers".';

export function createInspector(
  options: CreateInspectorOptions = {},
): Inspector {
  const traceSafety =
    options.traceSafety ??
    resolveTraceSafetyOptions({
      redactionProfile: options.redactionProfile,
    });
  const runtime = createInspectorRuntime({
    enabled: options.enabled,
    writer: options.writer,
    traceSafety,
  });

  if (
    options.enabled !== false &&
    options.writer == null &&
    typeof options.traceDir === "string" &&
    options.traceDir.trim() !== ""
  ) {
    // Static text on purpose: never echo the caller's traceDir, which can
    // carry usernames, project names or control characters into logs.
    warn(TRACE_DIR_WITHOUT_WRITER_WARNING);
  }

  async function write(event: PersistedInspectEvent): Promise<void> {
    const safe = preparePersistedInspectEventForWrite(event, traceSafety);
    if (safe !== undefined) {
      await runtime.write(safe);
    }
  }

  async function run<T>(
    name: string,
    fn: () => T | Promise<T>,
    runOptions: InspectorRunOptions = {},
  ): Promise<T> {
    if (typeof fn !== "function") {
      throw new TypeError("inspector.run requires `fn` to be a function");
    }
    if (options.enabled === false) {
      return Promise.resolve(fn());
    }

    const runName = normalizeName(name, "unnamed-run");
    const runId = runOptions.runId ?? createRunId();
    const traceDir = runOptions.traceDir ?? options.traceDir ?? getDefaultTraceDir();
    const metadata = mergeMetadata(options.metadata, runOptions.metadata);
    const startedAt = nowIso();

    return runtime.runWithContext(
      {
        runId,
        runName,
        traceDir,
        silent: runOptions.silent ?? options.silent ?? true,
        metadata,
      },
      async () => {
        await write({
          schemaVersion: INSPECTOR_PERSISTED_SCHEMA_VERSION,
          eventId: `${runId}_started`,
          runId,
          kind: "RUN",
          name: runName,
          status: "running",
          timestamp: startedAt,
          startedAt,
          confidence: "explicit",
          source: { type: "manual", name: "createInspector" },
          attributes: {
            legacyEvent: "run_started",
            ...(metadata !== undefined ? { metadata } : {}),
          },
        });

        try {
          const result = await Promise.resolve(fn());
          const endedAt = nowIso();
          await write({
            schemaVersion: INSPECTOR_PERSISTED_SCHEMA_VERSION,
            eventId: `${runId}_completed`,
            runId,
            kind: "RUN",
            name: runName,
            status: "ok",
            timestamp: endedAt,
            endedAt,
            durationMs: durationMs(startedAt, endedAt),
            confidence: "explicit",
            source: { type: "manual", name: "createInspector" },
            attributes: { legacyEvent: "run_completed" },
            ...(options.capture?.onSuccess === "metadata-only"
              ? { outputSummary: summarizeValue(result) }
              : {}),
          });
          return result;
        } catch (error) {
          const endedAt = nowIso();
          await write({
            schemaVersion: INSPECTOR_PERSISTED_SCHEMA_VERSION,
            eventId: `${runId}_completed`,
            runId,
            kind: "RUN",
            name: runName,
            status: "error",
            timestamp: endedAt,
            endedAt,
            durationMs: durationMs(startedAt, endedAt),
            confidence: "explicit",
            source: { type: "manual", name: "createInspector" },
            attributes: { legacyEvent: "run_completed" },
            ...(options.capture?.onError === "metadata-only"
              ? { outputSummary: summarizeCapturedError(error) }
              : {}),
            error: toPersistedError(error),
          });
          throw error;
        }
      },
    );
  }

  async function step<T>(
    name: string,
    fn: () => T | Promise<T>,
    stepOptions: InspectorStepOptions = {},
  ): Promise<T> {
    if (typeof fn !== "function") {
      throw new TypeError("inspector.step requires `fn` to be a function");
    }
    if (options.enabled === false || !runtime.getCurrentContext()) {
      return Promise.resolve(fn());
    }

    const context = runtime.getCurrentContext()!;
    const stepName = normalizeName(name, "unnamed-step");
    const stepId = createStepId();
    const parentId = runtime.getCurrentStepId();
    const stepType = stepOptions.type ?? "logic";
    const startedAt = nowIso();
    const attributes = {
      legacyEvent: "step_started",
      stepId,
      stepType,
      ...(stepOptions.metadata !== undefined
        ? { metadata: stepOptions.metadata }
        : {}),
    };

    await write({
      schemaVersion: INSPECTOR_PERSISTED_SCHEMA_VERSION,
      eventId: `${stepId}_started`,
      runId: context.runId,
      ...(parentId !== undefined ? { parentId } : {}),
      kind: stepTypeToKind(stepType),
      name: stepName,
      status: "running",
      timestamp: startedAt,
      startedAt,
      confidence: "explicit",
      source: { type: "manual", name: "createInspector" },
      attributes,
    });

    return runtime.runWithStepContext(stepId, async () => {
      try {
        const result = await Promise.resolve(fn());
        const endedAt = nowIso();
        await write({
          schemaVersion: INSPECTOR_PERSISTED_SCHEMA_VERSION,
          eventId: `${stepId}_completed`,
          runId: context.runId,
          kind: stepTypeToKind(stepType),
          name: stepName,
          status: "ok",
          timestamp: endedAt,
          endedAt,
          durationMs: durationMs(startedAt, endedAt),
          confidence: "explicit",
          source: { type: "manual", name: "createInspector" },
          attributes: {
            legacyEvent: "step_completed",
            stepId,
            stepType,
          },
          ...(options.capture?.onSuccess === "metadata-only"
            ? { outputSummary: summarizeValue(result) }
            : {}),
        });
        return result;
      } catch (error) {
        const endedAt = nowIso();
        await write({
          schemaVersion: INSPECTOR_PERSISTED_SCHEMA_VERSION,
          eventId: `${stepId}_completed`,
          runId: context.runId,
          kind: stepTypeToKind(stepType),
          name: stepName,
          status: "error",
          timestamp: endedAt,
          endedAt,
          durationMs: durationMs(startedAt, endedAt),
          confidence: "explicit",
          source: { type: "manual", name: "createInspector" },
          attributes: {
            legacyEvent: "step_completed",
            stepId,
            stepType,
          },
          ...(options.capture?.onError === "metadata-only"
            ? { outputSummary: summarizeCapturedError(error) }
            : {}),
          error: toPersistedError(error),
        });
        throw error;
      }
    });
  }

  const inspector: Inspector = {
    runtime,
    run,
    step,
    tool(name, fn, toolOptions) {
      const toolName = normalizeName(name, "unknown-tool");
      return step(`tool:${toolName}`, fn, {
        ...toolOptions,
        type: "tool",
        metadata: {
          ...(toolOptions?.metadata ?? {}),
          toolName,
        },
      });
    },
    llm(name, fn, llmOptions) {
      const model = normalizeName(name, "unknown-model");
      return step(`llm:${model}`, fn, {
        ...llmOptions,
        type: "llm",
        metadata: {
          ...(llmOptions?.metadata ?? {}),
          model,
        },
      });
    },
    observe(name, fn, observeOptions) {
      return async (...args) =>
        step(name, () => Promise.resolve(fn(...args)), observeOptions);
    },
    async observeOutcome(name, outcomeOptions) {
      const ctx = runtime.getCurrentContext();
      if (!ctx) return;
      let normalized;
      try {
        normalized = normalizeObserveOutcomeInput(name, outcomeOptions);
      } catch {
        return;
      }
      const outcomeId = createStepId();
      const parentId = runtime.getCurrentStepId();
      await write({
        schemaVersion: INSPECTOR_PERSISTED_SCHEMA_VERSION,
        eventId: outcomeId,
        runId: ctx.runId,
        ...(parentId !== undefined ? { parentId } : {}),
        kind: "OUTCOME",
        name: normalized.name,
        status: normalized.status === "failed" ? "error" : "ok",
        timestamp: new Date(normalized.observedAt).toISOString(),
        confidence: "explicit",
        source: { type: "manual", name: "createInspector" },
        attributes: {
          legacyEvent: "outcome_observed",
          outcomeId,
          outcomeStatus: normalized.status,
          expectation: normalized.expectation,
          ...(normalized.method !== undefined ? { method: normalized.method } : {}),
          ...(normalized.actual !== undefined ? { actual: normalized.actual } : {}),
          ...(normalized.evidence !== undefined ? { evidence: normalized.evidence } : {}),
          observedAt: new Date(normalized.observedAt).toISOString(),
        },
        ...(normalized.actual !== undefined ? { outputSummary: normalized.actual } : {}),
      });
    },
    getDiagnostics() {
      return runtime.getDiagnostics();
    },
    flush() {
      return runtime.flush();
    },
    close() {
      return runtime.close();
    },
  };

  return inspector;
}

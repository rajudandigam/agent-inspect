import path from "node:path";

import type { AgentAction, AgentFinish } from "@langchain/core/agents";
import { BaseCallbackHandler } from "@langchain/core/callbacks/base";
import type { Serialized } from "@langchain/core/load/serializable";
import type { LLMResult } from "@langchain/core/outputs";
import type { ChainValues } from "@langchain/core/utils/types";

/** Subpaths like `@langchain/core/messages/base` are not package exports; derive from the handler contract. */
type ChatModelMessages = Parameters<
  NonNullable<BaseCallbackHandler["handleChatModelStart"]>
>[1];
type RetrieverDocuments = Parameters<
  NonNullable<BaseCallbackHandler["handleRetrieverEnd"]>
>[0];
import {
  createAdapterPreviewCapture,
  getCurrentCorrelationMetadata,
  type AdapterCaptureDiagnostics,
  type AdapterPreviewCapture,
  type InspectEvent,
  type InspectKind,
} from "agent-inspect/advanced";
import { Redactor } from "agent-inspect/logs";

import {
  extractLangGraphMetadata,
  extractModelAlias,
  extractModelName,
  extractServedModelName,
  extractTokenUsage,
  toPlainMetadata,
} from "./metadata.js";
import {
  createLlmStreamState,
  recordLlmStreamToken,
  streamMetadataFromState,
  type LlmStreamState,
} from "./streaming-metadata.js";
import { applyToolIdentityAttributes, resolveToolIdentity } from "./tool-identity.js";
import { resolvePersistIntent } from "./persist-intent.js";
import { LangChainTracePersistence } from "./trace-persistence.js";
import type { AgentInspectCallbackOptions } from "./types.js";

type StartEntry = {
  ts: number;
  kind: InspectKind;
  langGraph?: Record<string, unknown>;
  modelAlias?: string;
  requestedModel?: string;
  configuredModel?: string;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function serializedLabel(s: Serialized): string | undefined {
  if (typeof s.name === "string" && s.name.trim()) return s.name;
  if (Array.isArray(s.id) && s.id.length > 0) return s.id[s.id.length - 1];
  return s.type;
}

function errorShape(err: unknown): { errorName?: string; errorMessage: string } {
  if (err instanceof Error) {
    return { errorName: err.name, errorMessage: err.message };
  }
  return { errorMessage: String(err) };
}

export class AgentInspectCallback extends BaseCallbackHandler {
  name = "agent-inspect";
  /**
   * Ensure LangGraph/LangChain awaits async handler work (persistence) before
   * invoke/stream settles. Required for deterministic standalone envelopes.
   */
  awaitHandlers = true;

  readonly #opts: Required<
    Pick<AgentInspectCallbackOptions, "capture" | "silent" | "maxPreviewChars">
  > &
    AgentInspectCallbackOptions;

  readonly #redactor: Redactor;
  readonly #capture: AdapterPreviewCapture;
  readonly #persistence?: LangChainTracePersistence;
  #events: InspectEvent[] = [];
  readonly #starts = new Map<string, StartEntry>();
  readonly #streamState = new Map<string, LlmStreamState>();
  readonly #deferredPersistStart = new Map<
    string,
    {
      lcParentRunId?: string;
      name: string;
      kind: InspectKind;
      startTime: number;
      attributes: Record<string, unknown>;
    }
  >();
  #rootRunId?: string;

  constructor(options: AgentInspectCallbackOptions = {}) {
    super({});
    const intent = resolvePersistIntent(options);
    this.#opts = {
      capture: options.capture ?? "metadata-only",
      silent: options.silent ?? false,
      maxPreviewChars: options.maxPreviewChars ?? 200,
      runName: options.runName ?? "langchain-agent",
      ...options,
      persist: intent.persist,
    };
    this.#redactor = new Redactor({ rules: this.#opts.redact });
    this.#capture = createAdapterPreviewCapture({
      capture: this.#opts.capture === "preview" ? "preview" : "metadata-only",
      redactionProfile: this.#opts.redactionProfile,
      maxPreviewChars: this.#opts.maxPreviewChars,
      redact: this.#opts.redact,
      onDiagnostic: this.#opts.onDiagnostic,
    });
    if (intent.contradictory && !this.#opts.silent) {
      console.error(
        "[agent-inspect:langchain] persist:false with traceDir set — traces stay in-memory; remove traceDir or set persist:true",
      );
    }
    if (intent.persist) {
      this.#persistence = new LangChainTracePersistence({
        runName: this.#opts.runName,
        traceDir: this.#opts.traceDir,
        runId: this.#opts.runId,
        redact: this.#opts.redact,
        silent: this.#opts.silent,
        maxPreviewChars: this.#capture.maxPreviewChars,
        redactionProfile: this.#opts.redactionProfile,
      });
    }
  }

  getEvents(): InspectEvent[] {
    return this.#events.map((e) => ({
      ...e,
      attributes: e.attributes ? { ...e.attributes } : undefined,
      source: { ...e.source },
    }));
  }

  clear(): void {
    this.#events = [];
    this.#starts.clear();
    this.#streamState.clear();
    this.#deferredPersistStart.clear();
    this.#rootRunId = undefined;
    this.#persistence?.reset();
  }

  /**
   * Bounded adapter diagnostics for the current invocation (counts only).
   * Safe for CLI/MCP summaries — no absolute paths or payloads.
   *
   * @experimental
   */
  getDiagnostics(): {
    lateEventCount: number;
    activeRunCount: number;
    endedRunCount: number;
    pendingRelationshipCount: number;
    knownRelationshipCount: number;
    syntheticGroupCount: number;
    selfParentRejectedCount: number;
    ambiguousRelationshipCount: number;
    envelopeStarted: boolean;
    finalized: boolean;
    completionGeneration: number;
    hasTerminalError: boolean;
    inMemoryEventCount: number;
    deferredPersistStartCount: number;
    capture: AdapterCaptureDiagnostics;
  } {
    const base = this.#persistence?.getDiagnostics() ?? {
      lateEventCount: 0,
      activeRunCount: 0,
      endedRunCount: 0,
      pendingRelationshipCount: 0,
      knownRelationshipCount: 0,
      syntheticGroupCount: 0,
      selfParentRejectedCount: 0,
      ambiguousRelationshipCount: 0,
      envelopeStarted: false,
      finalized: false,
      completionGeneration: 0,
      hasTerminalError: false,
    };
    return {
      ...base,
      inMemoryEventCount: this.#events.length,
      deferredPersistStartCount: this.#deferredPersistStart.size,
      capture: this.#capture.getDiagnostics(),
    };
  }

  /**
   * Drain deferred completion work (microtask finalization).
   * Idempotent. Failures are isolated and never thrown to user code.
   *
   * @experimental Additive finalization API for serverless / unusual callback shapes.
   */
  async flush(): Promise<void> {
    try {
      await this.#persistence?.flush();
    } catch (err) {
      if (!this.#opts.silent) {
        console.error("[agent-inspect:langchain]", err);
      }
    }
  }

  /**
   * Complete the standalone envelope when started. Fallback when automatic
   * completion cannot run (e.g. process shutdown). Idempotent.
   * Failures are isolated and never thrown to user code.
   *
   * @experimental Additive finalization API for serverless / unusual callback shapes.
   */
  async finalize(options?: {
    status?: "success" | "error";
    errorMessage?: string;
  }): Promise<void> {
    try {
      await this.#persistence?.finalize(options);
    } catch (err) {
      if (!this.#opts.silent) {
        console.error("[agent-inspect:langchain]", err);
      }
    }
  }

  /**
   * `flush()` then `finalize()`. Idempotent. Failures are isolated.
   *
   * @experimental Additive finalization API for serverless / unusual callback shapes.
   */
  async close(): Promise<void> {
    try {
      await this.flush();
      await this.finalize();
    } catch (err) {
      if (!this.#opts.silent) {
        console.error("[agent-inspect:langchain]", err);
      }
    }
  }

  /**
   * When persist mode has already finalized an envelope, rotate to a new
   * invocation before the next start so reused handlers do not mix runs.
   */
  #prepareCallbackInvocation(): void {
    const persistence = this.#persistence;
    if (!persistence?.lifecycle.finalized) return;
    this.#events = [];
    this.#starts.clear();
    this.#streamState.clear();
    this.#deferredPersistStart.clear();
    this.#rootRunId = undefined;
    persistence.beginNewInvocation();
  }

  #streamPreviewLimit(): number {
    if (!this.#capture.previewEnabled) return 0;
    return this.#opts.maxStreamPreviewChars ?? this.#capture.maxPreviewChars;
  }

  #attachStreamMetadata(attrs: Record<string, unknown>, lcRunId: string): void {
    const meta = streamMetadataFromState(this.#streamState.get(lcRunId), {
      capturePreview: this.#opts.capture === "preview",
      maxPreviewChars: this.#streamPreviewLimit(),
    });
    if (meta) {
      Object.assign(attrs, meta);
    }
  }

  #clearStreamState(lcRunId: string): void {
    this.#streamState.delete(lcRunId);
    this.#deferredPersistStart.delete(lcRunId);
  }

  #mergeCorrelation(attrs: Record<string, unknown>): void {
    if (this.#opts.capture === "none") return;
    try {
      const corr = getCurrentCorrelationMetadata();
      if (!corr) return;
      for (const [key, value] of Object.entries(corr)) {
        if (typeof value === "string" && value.length > 0) {
          attrs[key] = value;
        }
      }
    } catch {
      /* instrumentation must not throw */
    }
  }

  async #persistLlmStepStart(
    lcRunId: string,
    lcParentRunId: string | undefined,
    name: string,
    kind: InspectKind,
    startTime: number,
    attributes: Record<string, unknown>,
  ): Promise<void> {
    if (this.#opts.stream && this.#opts.persist) {
      this.#deferredPersistStart.set(lcRunId, {
        lcParentRunId,
        name,
        kind,
        startTime,
        attributes: { ...attributes },
      });
      return;
    }
    await this.#persistStepStart(lcRunId, lcParentRunId, name, kind, attributes, startTime);
  }

  async #flushDeferredPersistStart(
    lcRunId: string,
    completionAttributes: Record<string, unknown>,
  ): Promise<void> {
    const pending = this.#deferredPersistStart.get(lcRunId);
    if (!pending || !this.#opts.persist) return;
    const merged = {
      ...pending.attributes,
      ...completionAttributes,
    };
    await this.#persistStepStart(
      lcRunId,
      pending.lcParentRunId,
      pending.name,
      pending.kind,
      merged,
      pending.startTime,
    );
    this.#deferredPersistStart.delete(lcRunId);
  }

  #ensureRoot(lcRunId: string, parentRunId?: string): void {
    if (parentRunId) return;
    if (!this.#rootRunId) this.#rootRunId = lcRunId;
  }

  #traceRunId(lcRunId: string): string {
    return this.#rootRunId ?? lcRunId;
  }

  #durationFor(lcRunId: string): number | undefined {
    const s = this.#starts.get(lcRunId);
    if (!s) return undefined;
    return Date.now() - s.ts;
  }

  #rememberStart(lcRunId: string, kind: InspectKind): void {
    this.#starts.set(lcRunId, { ts: Date.now(), kind });
  }

  #rememberStartMetadata(lcRunId: string, attrs: Record<string, unknown>): void {
    const start = this.#starts.get(lcRunId);
    if (!start || !isRecord(attrs.langGraph)) return;
    this.#starts.set(lcRunId, { ...start, langGraph: { ...attrs.langGraph } });
  }

  #attachStartMetadata(attrs: Record<string, unknown>, lcRunId: string): void {
    const langGraph = this.#starts.get(lcRunId)?.langGraph;
    if (langGraph && !attrs.langGraph) attrs.langGraph = { ...langGraph };
  }

  #clearStart(lcRunId: string): void {
    this.#starts.delete(lcRunId);
  }

  #baseAttrs(
    lcRunId: string,
    parentRunId: string | undefined,
    tags: string[] | undefined,
    runNameArg: string | undefined,
  ): Record<string, unknown> {
    const out: Record<string, unknown> = {
      langchainRunId: lcRunId,
    };
    if (parentRunId) out.parentRunId = parentRunId;
    if (this.#opts.runName) out.adapterRunName = this.#opts.runName;
    if (runNameArg) out.runName = runNameArg;
    // Never persist absolute local paths (usernames / machine layout) on events.
    if (this.#opts.persist) out.traceStorage = "local";
    const configuredTraceDir = this.#opts.traceDir?.trim();
    if (
      configuredTraceDir &&
      !path.isAbsolute(configuredTraceDir) &&
      !/^[A-Za-z]:[\\/]/.test(configuredTraceDir)
    ) {
      out.workspaceRelativeTraceDir = configuredTraceDir;
    }
    const cap = this.#opts.capture;
    if (cap !== "none" && tags?.length) out.tags = [...tags];
    return out;
  }

  #mergeMetadata(
    attrs: Record<string, unknown>,
    metadata: Record<string, unknown> | undefined,
  ): void {
    if (this.#opts.capture === "none" || !metadata) return;
    attrs.metadata = this.#redactor.redactRecord(toPlainMetadata(metadata));
    const langGraph = extractLangGraphMetadata(metadata);
    if (langGraph) attrs.langGraph = this.#redactor.redactRecord(langGraph);
  }

  #applyPreview(attrs: Record<string, unknown>, previews: Record<string, unknown>): void {
    this.#capture.applyPreviewFields(attrs, previews);
  }

  #pushEvent(ev: InspectEvent): void {
    try {
      const attributes = ev.attributes
        ? this.#redactor.redactRecord({ ...ev.attributes })
        : undefined;
      this.#events.push({ ...ev, attributes });
    } catch (err) {
      if (!this.#opts.silent) {
        console.error("[agent-inspect:langchain]", err);
      }
    }
  }

  async #persistStepStart(
    lcRunId: string,
    lcParentRunId: string | undefined,
    name: string,
    kind: InspectKind,
    attrs: Record<string, unknown>,
    startTime: number,
  ): Promise<void> {
    await this.#persistence?.onStepStart({
      lcRunId,
      lcParentRunId,
      name,
      kind,
      startTime,
      attributes: attrs,
    });
  }

  async #persistStepEnd(
    lcRunId: string,
    lcParentRunId: string | undefined,
    status: "success" | "error",
    endTime: number,
    durationMs: number | undefined,
    errorMessage?: string,
    completionAttributes?: Record<string, unknown>,
  ): Promise<void> {
    await this.#persistence?.onStepEnd({
      lcRunId,
      lcParentRunId,
      endTime,
      durationMs,
      status,
      errorMessage,
      completionAttributes,
    });
  }

  async #persistInstant(
    lcRunId: string,
    lcParentRunId: string | undefined,
    name: string,
    kind: InspectKind,
    attrs: Record<string, unknown>,
    status: "success" | "error",
    errorMessage?: string,
  ): Promise<void> {
    await this.#persistence?.onInstantStep({
      lcRunId,
      lcParentRunId,
      name,
      kind,
      timestamp: Date.now(),
      attributes: attrs,
      status,
      errorMessage,
    });
  }

  /**
   * Match CallbackManager's runtime call order (parentRunId 4th), same as
   * handleLLMStart / handleToolStart — not the declared CallbackHandlerMethods
   * TypeScript order that puts runType 4th and parentRunId 8th.
   */
  override async handleChainStart(
    chain: Serialized,
    inputs: ChainValues,
    runId: string,
    parentRunId?: string,
    tags?: string[],
    metadata?: Record<string, unknown>,
    runType?: string,
    runName?: string,
    _extra?: Record<string, unknown>,
  ): Promise<void> {
    void runType;
    this.#prepareCallbackInvocation();
    this.#ensureRoot(runId, parentRunId);
    this.#rememberStart(runId, "CHAIN");
    const label = serializedLabel(chain) ?? "chain";
    const previews: Record<string, unknown> = {};
    if (this.#opts.capture === "preview") previews.inputPreview = inputs;
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, runName),
    };
    this.#mergeMetadata(attrs, metadata);
    this.#applyPreview(attrs, previews);
    this.#rememberStartMetadata(runId, attrs);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:CHAIN:start`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: `chain:${runName ?? label}`,
      kind: "CHAIN",
      timestamp: ts,
      status: "running",
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepStart(runId, parentRunId, `chain:${runName ?? label}`, "CHAIN", attrs, ts);
  }

  override async handleChainEnd(
    outputs: ChainValues,
    runId: string,
    parentRunId?: string,
    tags?: string[],
    _kwargs?: { inputs?: Record<string, unknown> },
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const durationMs = this.#durationFor(runId);
    const previews: Record<string, unknown> = {};
    if (this.#opts.capture === "preview") previews.outputPreview = outputs;
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
    };
    this.#attachStartMetadata(attrs, runId);
    this.#clearStart(runId);
    this.#applyPreview(attrs, previews);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:CHAIN:end`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "chain:end",
      kind: "CHAIN",
      timestamp: ts,
      status: "ok",
      durationMs,
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepEnd(runId, parentRunId, "success", ts, durationMs);
  }

  override async handleChainError(
    err: unknown,
    runId: string,
    parentRunId?: string,
    tags?: string[],
    _kwargs?: { inputs?: Record<string, unknown> },
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const durationMs = this.#durationFor(runId);
    const { errorName, errorMessage } = errorShape(err);
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
      errorName,
      errorMessage,
    };
    this.#attachStartMetadata(attrs, runId);
    this.#clearStart(runId);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:CHAIN:error`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "chain:error",
      kind: "CHAIN",
      timestamp: ts,
      status: "error",
      durationMs,
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepEnd(runId, parentRunId, "error", ts, durationMs, errorMessage);
  }

  #rememberModelAlias(lcRunId: string, metadata?: Record<string, unknown>): string | undefined {
    if (this.#opts.capture === "none") return undefined;
    const start = this.#starts.get(lcRunId);
    const modelAlias = extractModelAlias(metadata);
    if (start && modelAlias) this.#starts.set(lcRunId, { ...start, modelAlias });
    return modelAlias;
  }

  #rememberModelIdentities(
    lcRunId: string,
    requestedModel: string | undefined,
    configuredModel: string | undefined,
  ): void {
    if (this.#opts.capture === "none") return;
    const start = this.#starts.get(lcRunId);
    if (!start) return;
    this.#starts.set(lcRunId, {
      ...start,
      ...(requestedModel ? { requestedModel } : {}),
      ...(configuredModel ? { configuredModel } : {}),
    });
  }

  #applyModelIdentities(
    attrs: Record<string, unknown>,
    lcRunId: string,
    servedModel?: string,
  ): void {
    if (this.#opts.capture === "none") return;
    const start = this.#starts.get(lcRunId);
    if (start?.requestedModel) attrs.requestedModel = start.requestedModel;
    if (start?.configuredModel) attrs.configuredModel = start.configuredModel;
    if (servedModel) attrs.servedModel = servedModel;
  }

  override async handleLLMStart(
    llm: Serialized,
    prompts: string[],
    runId: string,
    parentRunId?: string,
    _extraParams?: Record<string, unknown>,
    tags?: string[],
    metadata?: Record<string, unknown>,
    runName?: string,
  ): Promise<void> {
    this.#prepareCallbackInvocation();
    this.#ensureRoot(runId, parentRunId);
    this.#rememberStart(runId, "LLM");
    const model = extractModelName(llm);
    const configuredModel = this.#rememberModelAlias(runId, metadata);
    const modelAlias = model ? undefined : configuredModel;
    this.#rememberModelIdentities(runId, model, configuredModel);
    const previews: Record<string, unknown> = {};
    if (this.#opts.capture === "preview") {
      previews.promptPreview = prompts.length === 1 ? prompts[0] : prompts;
    }
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, runName),
    };
    if (model && this.#opts.capture !== "none") attrs.model = model;
    this.#applyModelIdentities(attrs, runId);
    this.#mergeMetadata(attrs, metadata);
    this.#mergeCorrelation(attrs);
    this.#applyPreview(attrs, previews);
    this.#rememberStartMetadata(runId, attrs);
    const ts = Date.now();
    const stepName = `llm:${model ?? modelAlias ?? "llm"}`;
    this.#pushEvent({
      eventId: `${runId}:LLM:start`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: stepName,
      kind: "LLM",
      timestamp: ts,
      status: "running",
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistLlmStepStart(runId, parentRunId, stepName, "LLM", ts, attrs);
  }

  override async handleChatModelStart(
    llm: Serialized,
    messages: ChatModelMessages,
    runId: string,
    parentRunId?: string,
    _extraParams?: Record<string, unknown>,
    tags?: string[],
    metadata?: Record<string, unknown>,
    runName?: string,
  ): Promise<void> {
    this.#prepareCallbackInvocation();
    this.#ensureRoot(runId, parentRunId);
    this.#rememberStart(runId, "LLM");
    const model = extractModelName(llm);
    const configuredModel = this.#rememberModelAlias(runId, metadata);
    const modelAlias = model ? undefined : configuredModel;
    this.#rememberModelIdentities(runId, model, configuredModel);
    const previews: Record<string, unknown> = {};
    if (this.#opts.capture === "preview") previews.inputPreview = messages;
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, runName),
    };
    if (model && this.#opts.capture !== "none") attrs.model = model;
    this.#applyModelIdentities(attrs, runId);
    this.#mergeMetadata(attrs, metadata);
    this.#mergeCorrelation(attrs);
    this.#applyPreview(attrs, previews);
    this.#rememberStartMetadata(runId, attrs);
    const ts = Date.now();
    const stepName = `llm:${model ?? modelAlias ?? "llm"}`;
    this.#pushEvent({
      eventId: `${runId}:CHAT:start`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: stepName,
      kind: "LLM",
      timestamp: ts,
      status: "running",
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistLlmStepStart(runId, parentRunId, stepName, "LLM", ts, attrs);
  }

  override handleLLMNewToken(
    token: string,
    _idx: { prompt: number; completion: number },
    runId: string,
    _parentRunId?: string,
    _tags?: string[],
    _fields?: { chunk?: unknown },
  ): void | Promise<void> {
    void _idx;
    void _parentRunId;
    void _tags;
    void _fields;
    try {
      if (!this.#opts.stream) return;
      let state = this.#streamState.get(runId);
      if (!state) {
        state = createLlmStreamState();
        this.#streamState.set(runId, state);
      }
      recordLlmStreamToken(state, token, Date.now(), this.#streamPreviewLimit());
    } catch (err) {
      if (!this.#opts.silent) {
        console.error("[agent-inspect:langchain]", err);
      }
    }
  }

  override async handleLLMEnd(
    output: LLMResult,
    runId: string,
    parentRunId?: string,
    tags?: string[],
    _extraParams?: Record<string, unknown>,
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const durationMs = this.#durationFor(runId);
    const tokens = extractTokenUsage(output);
    const start = this.#starts.get(runId);
    // Keep the previous allow-list fallback: a configured alias fills in only
    // when the serialized request had no model name.
    const model =
      extractModelName(output) ?? (start?.requestedModel ? undefined : start?.modelAlias);
    const servedModel = extractServedModelName(output);
    const previews: Record<string, unknown> = {};
    if (this.#opts.capture === "preview") previews.outputPreview = output;
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
    };
    if (model && this.#opts.capture !== "none") attrs.model = model;
    if (tokens && this.#opts.capture !== "none") attrs.tokens = tokens;
    this.#applyModelIdentities(attrs, runId, servedModel);
    this.#attachStartMetadata(attrs, runId);
    this.#clearStart(runId);
    this.#attachStreamMetadata(attrs, runId);
    this.#mergeCorrelation(attrs);
    this.#applyPreview(attrs, previews);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:LLM:end`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: `llm:${model ?? "llm"}`,
      kind: "LLM",
      timestamp: ts,
      status: "ok",
      durationMs,
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#flushDeferredPersistStart(runId, attrs);
    await this.#persistStepEnd(runId, parentRunId, "success", ts, durationMs, undefined, {
      ...attrs,
      name: `llm:${model ?? "llm"}`,
      kind: "LLM",
    });
    this.#clearStreamState(runId);
  }

  override async handleLLMError(
    err: unknown,
    runId: string,
    parentRunId?: string,
    tags?: string[],
    _extraParams?: Record<string, unknown>,
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const durationMs = this.#durationFor(runId);
    const { errorName, errorMessage } = errorShape(err);
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
      errorName,
      errorMessage,
    };
    this.#applyModelIdentities(attrs, runId);
    this.#attachStartMetadata(attrs, runId);
    this.#clearStart(runId);
    this.#attachStreamMetadata(attrs, runId);
    this.#mergeCorrelation(attrs);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:LLM:error`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "llm:error",
      kind: "LLM",
      timestamp: ts,
      status: "error",
      durationMs,
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#flushDeferredPersistStart(runId, attrs);
    await this.#persistStepEnd(runId, parentRunId, "error", ts, durationMs, errorMessage, {
      ...attrs,
      name: "llm:error",
      kind: "LLM",
    });
    this.#clearStreamState(runId);
  }

  override async handleToolStart(
    tool: Serialized,
    input: string,
    runId: string,
    parentRunId?: string,
    tags?: string[],
    metadata?: Record<string, unknown>,
    runName?: string,
    toolCallId?: string,
  ): Promise<void> {
    this.#prepareCallbackInvocation();
    this.#ensureRoot(runId, parentRunId);
    this.#rememberStart(runId, "TOOL");
    const identity = resolveToolIdentity(tool, runName, metadata, toolCallId);
    const previews: Record<string, unknown> = {};
    if (this.#opts.capture === "preview") previews.inputPreview = input;
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, runName),
    };
    applyToolIdentityAttributes(attrs, identity);
    this.#mergeMetadata(attrs, metadata);
    this.#applyPreview(attrs, previews);
    this.#rememberStartMetadata(runId, attrs);
    const ts = Date.now();
    const stepName = `tool:${identity.displayName}`;
    this.#pushEvent({
      eventId: `${runId}:TOOL:start`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: stepName,
      kind: "TOOL",
      timestamp: ts,
      status: "running",
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepStart(runId, parentRunId, stepName, "TOOL", attrs, ts);
  }

  override async handleToolEnd(
    output: unknown,
    runId: string,
    parentRunId?: string,
    tags?: string[],
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const durationMs = this.#durationFor(runId);
    const previews: Record<string, unknown> = {};
    if (this.#opts.capture === "preview") previews.outputPreview = output;
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
    };
    this.#attachStartMetadata(attrs, runId);
    this.#clearStart(runId);
    this.#applyPreview(attrs, previews);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:TOOL:end`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "tool:end",
      kind: "TOOL",
      timestamp: ts,
      status: "ok",
      durationMs,
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepEnd(runId, parentRunId, "success", ts, durationMs);
  }

  override async handleToolError(
    err: unknown,
    runId: string,
    parentRunId?: string,
    tags?: string[],
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const durationMs = this.#durationFor(runId);
    const { errorName, errorMessage } = errorShape(err);
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
      errorName,
      errorMessage,
    };
    this.#attachStartMetadata(attrs, runId);
    this.#clearStart(runId);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:TOOL:error`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "tool:error",
      kind: "TOOL",
      timestamp: ts,
      status: "error",
      durationMs,
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepEnd(runId, parentRunId, "error", ts, durationMs, errorMessage);
  }

  override async handleRetrieverStart(
    retriever: Serialized,
    _query: string,
    runId: string,
    parentRunId?: string,
    tags?: string[],
    metadata?: Record<string, unknown>,
    name?: string,
  ): Promise<void> {
    void _query;
    this.#prepareCallbackInvocation();
    this.#ensureRoot(runId, parentRunId);
    this.#rememberStart(runId, "RETRIEVER");
    const rname = name ?? serializedLabel(retriever) ?? "retriever";
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
      retriever: rname,
    };
    this.#mergeMetadata(attrs, metadata);
    this.#rememberStartMetadata(runId, attrs);
    const ts = Date.now();
    const stepName = `retriever:${rname}`;
    this.#pushEvent({
      eventId: `${runId}:RETRIEVER:start`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: stepName,
      kind: "RETRIEVER",
      timestamp: ts,
      status: "running",
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepStart(runId, parentRunId, stepName, "RETRIEVER", attrs, ts);
  }

  override async handleRetrieverEnd(
    documents: RetrieverDocuments,
    runId: string,
    parentRunId?: string,
    tags?: string[],
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const durationMs = this.#durationFor(runId);
    const previews: Record<string, unknown> = {};
    if (this.#opts.capture === "preview" && documents.length > 0) {
      previews.documentPreview = documents.slice(0, 3);
    }
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
      documentCount: documents.length,
    };
    this.#attachStartMetadata(attrs, runId);
    this.#clearStart(runId);
    this.#applyPreview(attrs, previews);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:RETRIEVER:end`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "retriever:end",
      kind: "RETRIEVER",
      timestamp: ts,
      status: "ok",
      durationMs,
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepEnd(runId, parentRunId, "success", ts, durationMs);
  }

  override async handleRetrieverError(
    err: unknown,
    runId: string,
    parentRunId?: string,
    tags?: string[],
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const durationMs = this.#durationFor(runId);
    const { errorName, errorMessage } = errorShape(err);
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
      errorName,
      errorMessage,
    };
    this.#attachStartMetadata(attrs, runId);
    this.#clearStart(runId);
    const ts = Date.now();
    this.#pushEvent({
      eventId: `${runId}:RETRIEVER:error`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "retriever:error",
      kind: "RETRIEVER",
      timestamp: ts,
      status: "error",
      durationMs,
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistStepEnd(runId, parentRunId, "error", ts, durationMs, errorMessage);
  }

  override async handleAgentAction(
    action: AgentAction,
    runId: string,
    parentRunId?: string,
    tags?: string[],
  ): Promise<void> {
    this.#prepareCallbackInvocation();
    this.#ensureRoot(runId, parentRunId);
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
      tool: action.tool,
    };
    if (this.#opts.capture === "preview") {
      this.#applyPreview(attrs, {
        toolInputPreview: action.toolInput,
        logPreview: action.log,
      });
    }
    this.#pushEvent({
      eventId: `${runId}:AGENT:action:${Date.now()}`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "agent:action",
      kind: "DECISION",
      timestamp: Date.now(),
      status: "ok",
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistInstant(runId, parentRunId, "agent:action", "DECISION", attrs, "success");
  }

  override async handleAgentEnd(
    finish: AgentFinish,
    runId: string,
    parentRunId?: string,
    tags?: string[],
  ): Promise<void> {
    this.#ensureRoot(runId, parentRunId);
    const attrs: Record<string, unknown> = {
      ...this.#baseAttrs(runId, parentRunId, tags, undefined),
    };
    if (this.#opts.capture === "preview") {
      this.#applyPreview(attrs, {
        outputPreview: finish.returnValues,
        logPreview: finish.log,
      });
    }
    this.#pushEvent({
      eventId: `${runId}:AGENT:end:${Date.now()}`,
      runId: this.#traceRunId(runId),
      parentId: parentRunId,
      name: "agent:end",
      kind: "AGENT",
      timestamp: Date.now(),
      status: "ok",
      attributes: attrs,
      confidence: "explicit",
      source: { type: "adapter" },
    });
    await this.#persistInstant(runId, parentRunId, "agent:end", "AGENT", attrs, "success");
  }
}

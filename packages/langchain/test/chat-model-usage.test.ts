import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, AIMessageChunk } from "@langchain/core/messages";
import { ChatGenerationChunk, type ChatResult } from "@langchain/core/outputs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createLlmUsageRule, runTraceChecks } from "agent-inspect/checks";
import type { PersistedInspectEvent } from "agent-inspect/persisted";
import { openTrace } from "agent-inspect/readers";

import { AgentInspectCallback } from "../src/agent-inspect-callback.js";

class UsageOnMessageChatModel extends BaseChatModel {
  _llmType() {
    return "usage-on-message";
  }

  getLsParams(options: this["ParsedCallOptions"]) {
    return { ...super.getLsParams(options), ls_model_name: "configured-model" };
  }

  async _generate(): Promise<ChatResult> {
    const message = new AIMessage({
      content: "ok",
      usage_metadata: {
        input_tokens: 120,
        output_tokens: 30,
        total_tokens: 150,
        input_token_details: { cache_read: 20 },
      },
      response_metadata: { model_name: "served-model-2026-01" },
    });
    return { generations: [{ text: "ok", message }] };
  }

  async *_streamResponseChunks(): AsyncGenerator<ChatGenerationChunk> {
    yield new ChatGenerationChunk({ text: "ok", message: new AIMessageChunk({ content: "ok" }) });
    yield new ChatGenerationChunk({
      text: "",
      message: new AIMessageChunk({
        content: "",
        usage_metadata: { input_tokens: 7, output_tokens: 3, total_tokens: 10 },
      }),
    });
  }
}

class ServedModelChatModel extends UsageOnMessageChatModel {
  async _generate(): Promise<ChatResult> {
    return { ...(await super._generate()), llmOutput: { model_name: "served-model-v1" } };
  }

  async *_streamResponseChunks(): AsyncGenerator<ChatGenerationChunk> {
    yield new ChatGenerationChunk({ text: "ok", message: new AIMessageChunk({ content: "ok" }) });
    yield new ChatGenerationChunk({
      text: "",
      message: new AIMessageChunk({
        content: "",
        usage_metadata: {
          input_tokens: 120,
          output_tokens: 30,
          total_tokens: 150,
          input_token_details: { cache_read: 20, cache_creation: 4 },
          output_token_details: { reasoning: 6 },
        },
        response_metadata: { model_name: "served-model-v1" },
      }),
    });
  }
}

class RequestedModelChatModel extends ServedModelChatModel {
  toJSON() {
    const json = super.toJSON() as ReturnType<ServedModelChatModel["toJSON"]> & {
      kwargs?: Record<string, unknown>;
    };
    json.kwargs = { ...(json.kwargs ?? {}), model: "requested-model" };
    return json;
  }
}

class ZeroUsageChatModel extends UsageOnMessageChatModel {
  async _generate(): Promise<ChatResult> {
    const message = new AIMessage({
      content: "ok",
      usage_metadata: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
    });
    return { generations: [{ text: "ok", message }] };
  }
}

class MissingUsageChatModel extends UsageOnMessageChatModel {
  async _generate(): Promise<ChatResult> {
    const message = new AIMessage({ content: "ok" });
    return { generations: [{ text: "ok", message }] };
  }
}

class AbortingChatModel extends UsageOnMessageChatModel {
  async _generate(): Promise<ChatResult> {
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  }
}

class FailingChatModel extends UsageOnMessageChatModel {
  async _generate(): Promise<ChatResult> {
    throw new Error("provider unavailable");
  }
}

describe("chat models that report usage on the message", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-chat-usage-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  function createCallback(stream: boolean): AgentInspectCallback {
    return new AgentInspectCallback({
      runId: "chat-usage",
      runName: "chat-usage",
      traceDir: dir,
      persist: true,
      stream,
      silent: true,
    });
  }

  async function readPersistedRun(callback: AgentInspectCallback) {
    await callback.flush();
    const file = path.join(dir, "chat-usage.jsonl");
    const events = (await readFile(file, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as PersistedInspectEvent);
    return { file, events };
  }

  async function persistOneCall(stream = false) {
    const callback = createCallback(stream);
    await new UsageOnMessageChatModel({}).invoke("hi", { callbacks: [callback] });
    return readPersistedRun(callback);
  }

  it("persists the message token usage on the LLM completion", async () => {
    const { events } = await persistOneCall();
    const completed = events.find(
      (event) => event.kind === "LLM" && event.attributes?.legacyEvent === "step_completed",
    );

    expect(completed?.tokenUsage).toEqual({ input: 120, output: 30, total: 150, cached: 20 });
  });

  it("names the LLM step after the model LangChain reports at start", async () => {
    const { events } = await persistOneCall();
    const started = events.find(
      (event) => event.kind === "LLM" && event.attributes?.legacyEvent === "step_started",
    );

    expect(started?.name).toBe("llm:configured-model");
  });

  it("lets a token budget evaluate the run", async () => {
    const { file } = await persistOneCall();
    const read = await openTrace({ type: "file", path: file });
    const check = (maxTotalTokens: number) =>
      runTraceChecks(
        { read },
        { rules: [createLlmUsageRule({ maxTotalTokens })], runId: "chat-usage" },
      );

    expect(check(1_000).status).toBe("pass");
    expect(check(100).findings.map((finding) => finding.message).join(" ")).toContain("150");
    expect(check(149).status).toBe("fail");
    expect(check(149).findings.map((finding) => finding.message).join(" ")).toContain("150");
    expect(check(150).status).toBe("pass");
  });

  it.each([false, true])(
    "checks allowed models against the configured model with stream: %s",
    async (stream) => {
      const { file } = await persistOneCall(stream);
      const read = await openTrace({ type: "file", path: file });
      const result = runTraceChecks(
        { read },
        {
          rules: [createLlmUsageRule({ allowedModels: ["configured-model"] })],
          runId: "chat-usage",
        },
      );

      expect(result.status).toBe("pass");
    },
  );

  describe.each([false, true])("model identity with stream: %s", (stream) => {
    async function persistCallTo(model: BaseChatModel) {
      const callback = createCallback(stream);
      await model.invoke("hi", { callbacks: [callback] }).catch(() => undefined);
      const { file } = await readPersistedRun(callback);
      const read = await openTrace({ type: "file", path: file });
      return (allowedModel: string) =>
        runTraceChecks(
          { read },
          { rules: [createLlmUsageRule({ allowedModels: [allowedModel] })], runId: "chat-usage" },
        ).status;
    }

    it("prefers the model the provider reports over the configured alias", async () => {
      const statusWhenAllowing = await persistCallTo(new ServedModelChatModel({}));

      expect(statusWhenAllowing("served-model-v1")).toBe("pass");
      expect(statusWhenAllowing("configured-model")).toBe("fail");
    });

    it("falls back to the configured alias when the call fails", async () => {
      const statusWhenAllowing = await persistCallTo(new FailingChatModel({}));

      expect(statusWhenAllowing("configured-model")).toBe("pass");
    });
  });

  it("persists the usage reported by the last streamed chunk", async () => {
    const callback = createCallback(true);
    const stream = await new UsageOnMessageChatModel({}).stream("hi", { callbacks: [callback] });
    for await (const chunk of stream) expect(chunk).toBeDefined();
    const { events } = await readPersistedRun(callback);
    const completed = events.find(
      (event) => event.kind === "LLM" && event.attributes?.legacyEvent === "step_completed",
    );

    expect(completed?.tokenUsage).toEqual({ input: 7, output: 3, total: 10 });
  });

  it("keeps streamed cache, cache-write, and reasoning counts from the generation message", async () => {
    const callback = createCallback(true);
    const stream = await new ServedModelChatModel({}).stream("hi", { callbacks: [callback] });
    for await (const chunk of stream) expect(chunk).toBeDefined();
    const { events } = await readPersistedRun(callback);
    const completed = events.find(
      (event) => event.kind === "LLM" && event.attributes?.legacyEvent === "step_completed",
    );

    expect(completed?.tokenUsage).toEqual({
      input: 120,
      output: 30,
      total: 150,
      cached: 20,
      cacheWrite: 4,
      reasoning: 6,
    });
  });

  describe.each([false, true])("identity evidence with stream: %s", (stream) => {
    async function persistIdentity(model: BaseChatModel, invoke: "call" | "stream" = "call") {
      const callback = createCallback(stream);
      if (invoke === "stream") {
        const chunks = await model.stream("hi", { callbacks: [callback] });
        for await (const chunk of chunks) expect(chunk).toBeDefined();
      } else {
        await model.invoke("hi", { callbacks: [callback] }).catch(() => undefined);
      }
      const memory = callback.getEvents().filter((event) => event.kind === "LLM");
      const memoryEnd = memory.find((event) => event.status === "ok" || event.status === "error");
      const { file, events } = await readPersistedRun(callback);
      const read = await openTrace({ type: "file", path: file });
      const allow = (allowedModel: string) =>
        runTraceChecks(
          { read },
          { rules: [createLlmUsageRule({ allowedModels: [allowedModel] })], runId: "chat-usage" },
        ).status;
      return { memory, memoryEnd, events, allow };
    }

    function completedMeta(events: PersistedInspectEvent[]) {
      return events.find(
        (event) => event.kind === "LLM" && event.attributes?.legacyEvent === "step_completed",
      )?.attributes?.metadata as Record<string, unknown> | undefined;
    }

    it("records configured and served identities without changing the current allow-list verdict", async () => {
      const invoked = await persistIdentity(new ServedModelChatModel({}));
      expect(invoked.memoryEnd?.attributes).toMatchObject({
        configuredModel: "configured-model",
        servedModel: "served-model-v1",
      });
      expect(completedMeta(invoked.events)).toMatchObject({
        configuredModel: "configured-model",
        servedModel: "served-model-v1",
      });
      expect(invoked.allow("served-model-v1")).toBe("pass");
      expect(invoked.allow("configured-model")).toBe("fail");

      if (stream) {
        const streamed = await persistIdentity(new ServedModelChatModel({}), "stream");
        expect(completedMeta(streamed.events)).toMatchObject({
          configuredModel: "configured-model",
          servedModel: "served-model-v1",
        });
        // Actual stream currently keeps the configured alias as attributes.model.
        expect(streamed.allow("configured-model")).toBe("pass");
        expect(streamed.allow("served-model-v1")).toBe("fail");
      }
    });

    it("preserves requested, configured, and served names while keeping the current allow-list", async () => {
      const invoked = await persistIdentity(new RequestedModelChatModel({}));
      expect(completedMeta(invoked.events)).toMatchObject({
        requestedModel: "requested-model",
        configuredModel: "configured-model",
        servedModel: "served-model-v1",
      });
      if (stream) {
        // Deferred stream persist still merges the completion model onto start.
        expect(invoked.allow("served-model-v1")).toBe("pass");
        expect(invoked.allow("requested-model")).toBe("fail");
      } else {
        expect(invoked.allow("requested-model")).toBe("pass");
        expect(invoked.allow("served-model-v1")).toBe("fail");
      }
      expect(invoked.allow("configured-model")).toBe("fail");

      if (stream) {
        const streamed = await persistIdentity(new RequestedModelChatModel({}), "stream");
        expect(completedMeta(streamed.events)).toMatchObject({
          requestedModel: "requested-model",
          configuredModel: "configured-model",
          servedModel: "served-model-v1",
        });
        expect(streamed.allow("requested-model")).toBe("pass");
        expect(streamed.allow("served-model-v1")).toBe("fail");
      }
    });

    it("leaves a required missing served model unknown to the allow-list", async () => {
      const result = await persistIdentity(new MissingUsageChatModel({}));
      expect(completedMeta(result.events)?.servedModel).toBeUndefined();
      expect(result.allow("served-required")).toBe("fail");
    });
  });

  it("distinguishes zero usage from missing usage", async () => {
    const zero = createCallback(false);
    await new ZeroUsageChatModel({}).invoke("hi", { callbacks: [zero] });
    const zeroRead = await openTrace({ type: "file", path: (await readPersistedRun(zero)).file });
    expect(
      runTraceChecks(
        { read: zeroRead },
        { rules: [createLlmUsageRule({ maxTotalTokens: 0 })], runId: "chat-usage" },
      ).status,
    ).toBe("pass");

    const missing = createCallback(false);
    await new MissingUsageChatModel({}).invoke("hi", { callbacks: [missing] });
    const missingRead = await openTrace({
      type: "file",
      path: (await readPersistedRun(missing)).file,
    });
    const missingCheck = runTraceChecks(
      { read: missingRead },
      { rules: [createLlmUsageRule({ maxTotalTokens: 0 })], runId: "chat-usage" },
    );
    expect(missingCheck.status).toBe("fail");
    expect(missingCheck.findings[0]?.actual).toMatchObject({ reason: "unverifiable" });
  });

  it("records an abort without changing the thrown application error", async () => {
    const callback = createCallback(false);
    await expect(
      new AbortingChatModel({}).invoke("hi", { callbacks: [callback] }),
    ).rejects.toThrow("aborted");
    const { events } = await readPersistedRun(callback);
    expect(events.some((event) => event.kind === "LLM" && event.status === "error")).toBe(true);
  });

  it("keeps retry attempts as separate LLM calls and makes flush/close idempotent", async () => {
    const callback = createCallback(false);
    const model = new UsageOnMessageChatModel({});
    expect(await model.invoke("hi", { callbacks: [callback] })).toBeDefined();
    await callback.flush();
    expect(await model.invoke("hi", { callbacks: [callback] })).toBeDefined();
    await callback.flush();
    await callback.flush();
    await callback.close();
    await callback.close();
    const { readdir, readFile } = await import("node:fs/promises");
    const files = (await readdir(dir)).filter((name) => name.endsWith(".jsonl"));
    const events = (
      await Promise.all(files.map((name) => readFile(path.join(dir, name), "utf8")))
    )
      .flatMap((raw) => raw.split("\n").filter(Boolean))
      .map((line) => JSON.parse(line) as PersistedInspectEvent);
    expect(
      events.filter(
        (event) => event.kind === "LLM" && event.attributes?.legacyEvent === "step_completed",
      ),
    ).toHaveLength(2);
    expect(
      events.filter((event) => event.attributes?.legacyEvent === "run_completed").length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("records the same configured and served identities in memory when persist is off", async () => {
    const callback = new AgentInspectCallback({
      persist: false,
      silent: true,
      stream: false,
    });
    await new ServedModelChatModel({}).invoke("hi", { callbacks: [callback] });
    const end = callback.getEvents().find((event) => event.kind === "LLM" && event.status === "ok");
    expect(end?.attributes).toMatchObject({
      configuredModel: "configured-model",
      servedModel: "served-model-v1",
    });
  });

  it("closes an interrupted LLM start without throwing or inventing a second envelope", async () => {
    const callback = createCallback(false);
    await callback.handleChatModelStart(
      { lc: 1, type: "constructor", id: ["langchain", "Chat"], kwargs: {} },
      [],
      "llm-open",
    );
    await expect(callback.close()).resolves.toBeUndefined();
    await expect(callback.close()).resolves.toBeUndefined();
    const { events } = await readPersistedRun(callback);
    expect(events.filter((event) => event.attributes?.legacyEvent === "run_completed")).toHaveLength(
      1,
    );
  });

  it("records neither usage nor the model when capture is none", async () => {
    const callback = new AgentInspectCallback({ capture: "none", silent: true });
    await new UsageOnMessageChatModel({}).invoke("hi", { callbacks: [callback] });

    const llmEvents = callback.getEvents().filter((event) => event.kind === "LLM");
    expect(llmEvents.map((event) => event.name)).toEqual(["llm:llm", "llm:llm"]);
    expect(llmEvents.some((event) => event.attributes?.model !== undefined)).toBe(false);
    expect(llmEvents.some((event) => event.attributes?.tokens !== undefined)).toBe(false);
    expect(llmEvents.some((event) => event.attributes?.requestedModel !== undefined)).toBe(false);
    expect(llmEvents.some((event) => event.attributes?.configuredModel !== undefined)).toBe(false);
    expect(llmEvents.some((event) => event.attributes?.servedModel !== undefined)).toBe(false);
  });
});

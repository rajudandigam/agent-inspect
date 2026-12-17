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

  it("records neither usage nor the model when capture is none", async () => {
    const callback = new AgentInspectCallback({ capture: "none", silent: true });
    await new UsageOnMessageChatModel({}).invoke("hi", { callbacks: [callback] });

    const llmEvents = callback.getEvents().filter((event) => event.kind === "LLM");
    expect(llmEvents.map((event) => event.name)).toEqual(["llm:llm", "llm:llm"]);
    expect(llmEvents.some((event) => event.attributes?.model !== undefined)).toBe(false);
    expect(llmEvents.some((event) => event.attributes?.tokens !== undefined)).toBe(false);
  });
});

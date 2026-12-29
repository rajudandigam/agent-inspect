import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { generateText, streamText } from "ai";
import { MockLanguageModelV3, simulateReadableStream } from "ai/test";
import { afterEach, describe, expect, it } from "vitest";

import { agentInspect } from "@agent-inspect/ai-sdk";
import { createRunStatusRule, runTraceChecks } from "agent-inspect/checks";
import { readTrace } from "agent-inspect/readers";
import { fileWriter } from "agent-inspect/writers";
import type { PersistedInspectEvent } from "agent-inspect/persisted";

const usage = {
  inputTokens: {
    total: 4,
    noCache: 3,
    cacheRead: 1,
    cacheWrite: 0,
  },
  outputTokens: {
    total: 2,
    text: 2,
    reasoning: 0,
  },
};

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, "../../..");
const cliDist = path.join(repoRoot, "packages/cli/dist/index.cjs");
const builtCliHasCheckCommand =
  existsSync(cliDist) &&
  readFileSync(cliDist, "utf-8").includes("Run deterministic checks");

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function makeTraceDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ai-sdk-stream-status-"));
  tempDirs.push(dir);
  return dir;
}

function readPersistedEvents(dir: string): PersistedInspectEvent[] {
  const files = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
  expect(files).toHaveLength(1);
  return readFileSync(path.join(dir, files[0]!), "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as PersistedInspectEvent);
}

function terminalRows(
  events: PersistedInspectEvent[],
  kind: PersistedInspectEvent["kind"],
): PersistedInspectEvent[] {
  return events.filter((event) => event.kind === kind && event.status !== "running");
}

async function runStatusCheck(dir: string) {
  const files = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
  const read = await readTrace(
    { type: "file", path: path.join(dir, files[0]!) },
    { format: "agent-inspect-jsonl" },
  );
  return runTraceChecks(
    { read },
    { rules: [createRunStatusRule()] },
  );
}

function runTrajectoryCli(dir: string): { status: number | null; stdout: string } {
  const files = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
  const result = spawnSync(
    process.execPath,
    [cliDist, "check", path.join(dir, files[0]!), "--preset", "trajectory", "--json"],
    {
      encoding: "utf-8",
      env: { ...process.env, NODE_OPTIONS: "" },
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  return { status: result.status, stdout: result.stdout };
}

function streamModel(finishReason: {
  unified: "stop" | "error";
  raw: string;
}) {
  return new MockLanguageModelV3({
    provider: "fixture-provider",
    modelId: "stream-status-model",
    doStream: {
      stream: simulateReadableStream({
        chunks: [
          { type: "stream-start", warnings: [] },
          { type: "text-start", id: "text-1" },
          { type: "text-delta", id: "text-1", delta: "partial" },
          { type: "text-end", id: "text-1" },
          { type: "finish", finishReason, usage },
        ],
      }),
      response: { headers: {} },
    },
  });
}

async function consumeStream(
  dir: string,
  finishReason: { unified: "stop" | "error"; raw: string },
  runName: string,
): Promise<PersistedInspectEvent[]> {
  const integration = agentInspect({
    writer: fileWriter({ dir }),
    runName,
    capture: "metadata-only",
  });
  try {
    const result = streamText({
      model: streamModel(finishReason),
      prompt: "raw stream status prompt",
      experimental_telemetry: {
        isEnabled: true,
        recordInputs: false,
        recordOutputs: false,
        integrations: [integration],
      },
    });
    await result.text;
  } finally {
    await integration.flush();
    await integration.close();
  }
  return readPersistedEvents(dir);
}

describe("AI SDK stream status", () => {
  it("keeps a clean stream completion green for trajectory checks", async () => {
    const dir = makeTraceDir();
    const events = await consumeStream(dir, { unified: "stop", raw: "stop" }, "stream-ok");
    const llm = terminalRows(events, "LLM");
    const run = terminalRows(events, "RUN");

    expect(llm).toHaveLength(1);
    expect(run).toHaveLength(1);
    expect(llm[0]?.status).toBe("ok");
    expect(run[0]?.status).toBe("ok");
    expect(run[0]?.attributes?.finishReason).toBe("stop");
    expect((await runStatusCheck(dir)).ok).toBe(true);

    if (builtCliHasCheckCommand) {
      const cli = runTrajectoryCli(dir);
      expect(cli.status).toBe(0);
    }
  });

  it("records an explicit error finish on the owning step and run", async () => {
    const dir = makeTraceDir();
    const events = await consumeStream(
      dir,
      { unified: "error", raw: "error" },
      "stream-error",
    );
    const llm = terminalRows(events, "LLM");
    const run = terminalRows(events, "RUN");

    expect(llm).toHaveLength(1);
    expect(run).toHaveLength(1);
    expect(llm[0]?.status).toBe("error");
    expect(run[0]?.status).toBe("error");
    expect(llm[0]?.error).toEqual({ message: "AI SDK reported an error finish." });
    expect(run[0]?.error).toEqual({ message: "AI SDK reported an error finish." });
    expect(run[0]?.attributes?.finishReason).toBe("error");
    expect(JSON.stringify(events)).not.toContain("raw stream status prompt");
    expect(JSON.stringify(events)).not.toContain("partial");

    const read = await readTrace(
      { type: "file", path: path.join(dir, readdirSync(dir).find((name) => name.endsWith(".jsonl"))!) },
      { format: "agent-inspect-jsonl" },
    );
    expect(read.runs[0]?.status).toBe("error");

    const check = await runStatusCheck(dir);
    expect(check.ok).toBe(false);
    expect(check.findings.some((finding) => finding.ruleId === "run.status")).toBe(true);

    if (builtCliHasCheckCommand) {
      const cli = runTrajectoryCli(dir);
      expect(cli.status).toBe(1);
      expect(cli.stdout).toContain("run.status");
    }
  });

  it("classifies string and object error finish reasons without failing ordinary completions", async () => {
    const writerEvents: PersistedInspectEvent[][] = [];
    for (const finishReason of ["error", { unified: "error", raw: "provider-error" }] as const) {
      const dir = makeTraceDir();
      const integration = agentInspect({
        writer: fileWriter({ dir }),
        runName: "callback-error-finish",
        capture: "metadata-only",
      });
      await integration.onStart?.({
        functionId: "fixture-function",
        model: { provider: "fixture-provider", modelId: "fixture-model" },
        tools: {},
        prompt: "callback prompt",
        metadata: {},
      } as never);
      await integration.onStepStart?.({
        stepNumber: 0,
        steps: [],
        model: { provider: "fixture-provider", modelId: "fixture-model" },
        tools: {},
        activeTools: [],
        messages: [],
        functionId: "fixture-function",
        metadata: {},
      } as never);
      await integration.onStepFinish?.({
        stepNumber: 0,
        model: { provider: "fixture-provider", modelId: "fixture-model" },
        content: [],
        text: "",
        reasoning: [],
        files: [],
        sources: [],
        toolCalls: [],
        toolResults: [],
        finishReason,
        usage,
        warnings: [],
        functionId: "fixture-function",
        metadata: {},
      } as never);
      await integration.onFinish?.({
        stepNumber: 0,
        steps: [],
        model: { provider: "fixture-provider", modelId: "fixture-model" },
        content: [],
        text: "",
        reasoning: [],
        files: [],
        sources: [],
        toolCalls: [],
        toolResults: [],
        finishReason,
        usage,
        totalUsage: usage,
        warnings: [],
        functionId: "fixture-function",
        metadata: {},
      } as never);
      await integration.close();
      writerEvents.push(readPersistedEvents(dir));
    }

    for (const events of writerEvents) {
      expect(terminalRows(events, "LLM")[0]?.status).toBe("error");
      expect(terminalRows(events, "RUN")[0]?.status).toBe("error");
    }
  });

  it("does not fail a successful run because a previous child tool failed", async () => {
    const dir = makeTraceDir();
    const integration = agentInspect({
      writer: fileWriter({ dir }),
      runName: "recovered-tool",
      capture: "metadata-only",
    });

    await generateText({
      model: new MockLanguageModelV3({
        provider: "fixture-provider",
        modelId: "tool-recovery-model",
        doGenerate: {
          content: [{ type: "text", text: "recovered answer" }],
          finishReason: { unified: "stop", raw: "stop" },
          usage,
          response: {
            id: "recovery-response",
            modelId: "tool-recovery-model",
            timestamp: new Date("2026-06-25T00:00:00.000Z"),
          },
          warnings: [],
        },
      }),
      prompt: "recovery prompt",
      experimental_telemetry: {
        isEnabled: true,
        recordInputs: false,
        recordOutputs: false,
        integrations: [integration],
      },
    });
    await integration.flush();
    await integration.close();

    const events = readPersistedEvents(dir);
    expect(terminalRows(events, "RUN")[0]?.status).toBe("ok");

    const callbackDir = makeTraceDir();
    const callback = agentInspect({
      writer: fileWriter({ dir: callbackDir }),
      runName: "failed-tool-then-stop",
      capture: "metadata-only",
    });
    await callback.onStart?.({
      functionId: "fixture-function",
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      tools: {},
      prompt: "callback prompt",
      metadata: {},
    } as never);
    await callback.onStepStart?.({
      stepNumber: 0,
      steps: [],
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      tools: {},
      activeTools: [],
      messages: [],
      functionId: "fixture-function",
      metadata: {},
    } as never);
    await callback.onToolCallStart?.({
      stepNumber: 0,
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      toolCall: {
        type: "tool-call",
        toolCallId: "tool-call-1",
        toolName: "lookupSecret",
        input: { secret: "raw tool input" },
      },
      messages: [],
      functionId: "fixture-function",
      metadata: {},
    } as never);
    await callback.onToolCallFinish?.({
      stepNumber: 0,
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      toolCall: {
        type: "tool-call",
        toolCallId: "tool-call-1",
        toolName: "lookupSecret",
        input: { secret: "raw tool input" },
      },
      success: false,
      error: new Error("fixture tool failed"),
      durationMs: 1,
      functionId: "fixture-function",
      metadata: {},
    } as never);
    await callback.onStepFinish?.({
      stepNumber: 0,
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      content: [],
      text: "",
      reasoning: [],
      files: [],
      sources: [],
      toolCalls: [],
      toolResults: [],
      finishReason: { unified: "tool-calls", raw: "tool-calls" },
      usage,
      warnings: [],
      functionId: "fixture-function",
      metadata: {},
    } as never);
    await callback.onFinish?.({
      stepNumber: 0,
      steps: [],
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      content: [],
      text: "recovered answer",
      reasoning: [],
      files: [],
      sources: [],
      toolCalls: [],
      toolResults: [],
      finishReason: { unified: "stop", raw: "stop" },
      usage,
      totalUsage: usage,
      warnings: [],
      functionId: "fixture-function",
      metadata: {},
    } as never);
    await callback.close();

    const recovered = readPersistedEvents(callbackDir);
    expect(terminalRows(recovered, "TOOL")[0]?.status).toBe("error");
    expect(terminalRows(recovered, "LLM")[0]?.status).toBe("ok");
    expect(terminalRows(recovered, "RUN")[0]?.status).toBe("ok");
  });

  it("terminalizes abort and error callbacks once and ignores late completion", async () => {
    const abortDir = makeTraceDir();
    const aborting = agentInspect({
      writer: fileWriter({ dir: abortDir }),
      runName: "abort-run",
      capture: "metadata-only",
    });
    await aborting.onStart?.({
      functionId: "fixture-function",
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      tools: {},
      prompt: "callback prompt",
      metadata: {},
    } as never);
    await aborting.onStepStart?.({
      stepNumber: 0,
      steps: [],
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      tools: {},
      activeTools: [],
      messages: [],
      functionId: "fixture-function",
      metadata: {},
    } as never);

    if (typeof aborting.onAbort === "function") {
      await aborting.onAbort({} as never);
      const afterAbort = readPersistedEvents(abortDir);
      expect(terminalRows(afterAbort, "RUN")[0]?.status).toBe("error");
      expect(terminalRows(afterAbort, "LLM")[0]?.status).toBe("error");
    } else if (typeof aborting.onError === "function") {
      await aborting.onError(new Error("stream aborted"));
      const afterError = readPersistedEvents(abortDir);
      expect(terminalRows(afterError, "RUN")[0]?.status).toBe("error");
      expect(terminalRows(afterError, "LLM")[0]?.status).toBe("error");
    } else {
      await aborting.close();
      const afterClose = readPersistedEvents(abortDir);
      expect(terminalRows(afterClose, "RUN")[0]?.status).toBe("unknown");
      expect(terminalRows(afterClose, "LLM")[0]?.status).toBe("unknown");
    }

    const afterAbort = readPersistedEvents(abortDir);
    expect(terminalRows(afterAbort, "RUN")).toHaveLength(1);
    expect(terminalRows(afterAbort, "LLM")).toHaveLength(1);

    await aborting.onFinish?.({
      stepNumber: 0,
      steps: [],
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      content: [],
      text: "",
      reasoning: [],
      files: [],
      sources: [],
      toolCalls: [],
      toolResults: [],
      finishReason: { unified: "stop", raw: "stop" },
      usage,
      totalUsage: usage,
      warnings: [],
      functionId: "fixture-function",
      metadata: {},
    } as never);
    await aborting.close();

    const afterLate = readPersistedEvents(abortDir);
    expect(terminalRows(afterLate, "RUN")).toHaveLength(1);
    expect(terminalRows(afterLate, "LLM")).toHaveLength(1);
  });

  it("writes one terminal row when finish is delivered twice", async () => {
    const dir = makeTraceDir();
    const integration = agentInspect({
      writer: fileWriter({ dir }),
      runName: "finish-once",
      capture: "metadata-only",
    });
    await integration.onStart?.({
      functionId: "fixture-function",
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      tools: {},
      prompt: "callback prompt",
      metadata: {},
    } as never);
    await integration.onStepStart?.({
      stepNumber: 0,
      steps: [],
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      tools: {},
      activeTools: [],
      messages: [],
      functionId: "fixture-function",
      metadata: {},
    } as never);
    const finish = {
      stepNumber: 0,
      model: { provider: "fixture-provider", modelId: "fixture-model" },
      content: [],
      text: "",
      reasoning: [],
      files: [],
      sources: [],
      toolCalls: [],
      toolResults: [],
      finishReason: { unified: "error", raw: "error" },
      usage,
      totalUsage: usage,
      warnings: [],
      functionId: "fixture-function",
      metadata: {},
    };
    await integration.onStepFinish?.(finish as never);
    await integration.onStepFinish?.(finish as never);
    await integration.onFinish?.(finish as never);
    await integration.onFinish?.(finish as never);
    await integration.close();

    const events = readPersistedEvents(dir);
    expect(terminalRows(events, "LLM")).toHaveLength(1);
    expect(terminalRows(events, "RUN")).toHaveLength(1);
    expect(terminalRows(events, "LLM")[0]?.status).toBe("error");
    expect(terminalRows(events, "RUN")[0]?.status).toBe("error");
  });

  it("does not persist a successful finish when capture has no writer", async () => {
    const integration = agentInspect({
      runName: "disabled-capture",
      capture: "metadata-only",
    });
    const result = streamText({
      model: streamModel({ unified: "error", raw: "error" }),
      prompt: "disabled capture prompt",
      experimental_telemetry: {
        isEnabled: true,
        recordInputs: false,
        recordOutputs: false,
        integrations: [integration],
      },
    });
    await expect(result.text).resolves.toBe("partial");
    await integration.flush();
    await integration.close();
    expect(integration.getDiagnostics().writeFailures).toBe(0);
  });
});

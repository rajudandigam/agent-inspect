import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { generateText, jsonSchema, stepCountIs, tool } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { afterEach, describe, expect, it } from "vitest";

import { agentInspect } from "@agent-inspect/ai-sdk";
import { defineTraceContract, evaluateTraceContract } from "agent-inspect/checks";
import { readTrace } from "agent-inspect/readers";
import type { PersistedInspectEvent } from "agent-inspect/persisted";

const usage = {
  inputTokens: {
    total: 4,
    noCache: 4,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: {
    total: 3,
    text: 3,
    reasoning: 0,
  },
};

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function makeTraceDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ai-sdk-tool-attempt-"));
  tempDirs.push(dir);
  return dir;
}

function readEvents(dir: string): PersistedInspectEvent[] {
  const files = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
  expect(files).toHaveLength(1);
  return readFileSync(path.join(dir, files[0]!), "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as PersistedInspectEvent);
}

async function runCase(kind: "valid" | "invalid" | "unknown" | "recovered") {
  const dir = makeTraceDir();
  const integration = agentInspect({
    traceDir: dir,
    runName: "sample",
    capture: "metadata-only",
  });
  let calls = 0;
  let executions = 0;
  const name = kind === "unknown" ? "unlisted_fixture" : "lookup_fixture";
  const input = JSON.stringify({ row: kind === "invalid" ? "text" : 3 });
  const model = new MockLanguageModelV3({
    doGenerate: async () => {
      const first = ++calls === 1;
      return {
        content: first
          ? [
              {
                type: "tool-call",
                toolCallId: "call_1",
                toolName: name,
                input,
              },
            ]
          : [{ type: "text", text: "done" }],
        finishReason: { unified: first ? "tool-calls" : "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });

  try {
    const result = await generateText({
      model,
      prompt: "fixture",
      maxRetries: 0,
      stopWhen: stepCountIs(2),
      experimental_telemetry: {
        isEnabled: true,
        recordInputs: false,
        recordOutputs: false,
        integrations: [integration],
      },
      tools: {
        lookup_fixture: tool({
          description: "offline test",
          inputSchema: jsonSchema({
            type: "object",
            properties: { row: { type: "number" } },
            required: ["row"],
            additionalProperties: false,
          }),
          execute: async () => {
            executions += 1;
            if (kind === "recovered") throw new Error("fixture tool failed");
            return "found";
          },
        }),
      },
    });
    return {
      dir,
      executions,
      text: result.text,
      invalid: result.steps.flatMap((step) => step.toolCalls).filter((call) => call.invalid === true)
        .length,
    };
  } finally {
    await integration.flush();
    await integration.close();
  }
}

describe("AI SDK tool attempt characterization", () => {
  it("records an executed valid tool and keeps a recovered failure visible", async () => {
    const valid = await runCase("valid");
    expect(valid.executions).toBe(1);
    expect(valid.invalid).toBe(0);
    expect(valid.text).toBe("done");
    const validEvents = readEvents(valid.dir);
    expect(
      validEvents.filter((event) => event.kind === "TOOL" && event.status === "ok"),
    ).toHaveLength(1);
    expect(validEvents.filter((event) => event.kind === "RUN" && event.status === "ok")).toHaveLength(
      1,
    );

    const recovered = await runCase("recovered");
    expect(recovered.executions).toBe(1);
    expect(recovered.text).toBe("done");
    const recoveredEvents = readEvents(recovered.dir);
    expect(
      recoveredEvents.filter((event) => event.kind === "TOOL" && event.status === "error"),
    ).toHaveLength(1);
    expect(
      recoveredEvents.filter((event) => event.kind === "RUN" && event.status === "ok"),
    ).toHaveLength(1);
  });

  it("does not persist an unknown tool attempt as an executed TOOL row", async () => {
    const unknown = await runCase("unknown");
    expect(unknown.executions).toBe(0);
    expect(unknown.invalid).toBe(1);
    expect(unknown.text).toBe("done");

    const events = readEvents(unknown.dir);
    expect(events.filter((event) => event.kind === "TOOL")).toHaveLength(0);
    expect(JSON.stringify(events)).not.toContain("PRIVATE_TEST_PAYLOAD");

    const files = readdirSync(unknown.dir).filter((name) => name.endsWith(".jsonl"));
    const read = await readTrace(
      { type: "file", path: path.join(unknown.dir, files[0]!) },
      { format: "agent-inspect-jsonl" },
    );
    const required = evaluateTraceContract(
      { read },
      defineTraceContract({ tools: { required: ["unlisted_fixture"] } }),
    );
    expect(required.status).toBe("fail");
  });

  it("keeps persisted TOOL rows aligned with the application execute counter", async () => {
    const invalid = await runCase("invalid");
    const events = readEvents(invalid.dir);
    const completedTools = events.filter(
      (event) => event.kind === "TOOL" && event.status !== "running",
    );
    expect(completedTools).toHaveLength(invalid.executions);
    if (invalid.executions === 0) {
      expect(invalid.invalid).toBeGreaterThan(0);
      expect(completedTools).toHaveLength(0);
    }
  });
});

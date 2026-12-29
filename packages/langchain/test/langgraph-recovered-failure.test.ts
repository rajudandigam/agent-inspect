import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DynamicStructuredTool } from "@langchain/core/tools";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AgentInspectCallback } from "../src/agent-inspect-callback.js";

const langgraphAvailable = await import("@langchain/langgraph")
  .then(() => true)
  .catch(() => false);

describe.runIf(langgraphAvailable)("LangGraph recovered tool failure characterization", () => {
  let traceDir: string;

  beforeEach(async () => {
    traceDir = path.join(os.tmpdir(), `agent-inspect-lg-recover-${Date.now()}`);
    await mkdir(traceDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(traceDir, { recursive: true, force: true });
  });

  it.each([
    [false, true],
    [false, false],
    [true, true],
    [true, false],
  ] as const)(
    "keeps the failed tool visible for stream=%s recover=%s",
    async (stream, recover) => {
      const start = new Error("synthetic tool failure");
      const failing = new DynamicStructuredTool({
        name: "lookup_fixture",
        description: "offline",
        schema: {
          type: "object",
          properties: { row: { type: "number" } },
          required: ["row"],
        },
        func: async () => {
          throw start;
        },
      });
      const State = Annotation.Root({ result: Annotation<string>() });
      let caught = false;
      const graph = new StateGraph(State)
        .addNode("lookup", async (_state, config) => {
          try {
            await failing.invoke({ row: 1 } as never, config);
          } catch (error) {
            expect((error as Error).message).toBe(start.message);
            caught = true;
            if (!recover) throw error;
          }
          return { result: "handled" };
        })
        .addEdge(START, "lookup")
        .addEdge("lookup", END)
        .compile();

      const callback = new AgentInspectCallback({
        traceDir,
        stream,
        persist: true,
        silent: true,
      });

      try {
        if (recover) {
          await expect(graph.invoke({ result: "start" }, { callbacks: [callback] })).resolves.toEqual(
            expect.objectContaining({ result: "handled" }),
          );
        } else {
          await expect(graph.invoke({ result: "start" }, { callbacks: [callback] })).rejects.toThrow(
            /synthetic tool failure/,
          );
        }
      } finally {
        await callback.flush();
        await callback.close();
      }

      expect(caught).toBe(true);
      const files = (await readdir(traceDir)).filter((file) => file.endsWith(".jsonl"));
      expect(files).toHaveLength(1);
      const events = (await readFile(path.join(traceDir, files[0]!), "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { kind?: string; status?: string });
      expect(
        events.some((event) => event.kind === "TOOL" && event.status === "error"),
      ).toBe(true);
      const completed = events.filter((event) => event.kind === "RUN" && event.status !== "running");
      expect(completed).toHaveLength(1);
      // Current LangChain persistence treats any step error as a terminal run error,
      // including a handled tool failure. Changing that default needs a separate review.
      expect(completed[0]?.status).toBe("error");
    },
  );
});

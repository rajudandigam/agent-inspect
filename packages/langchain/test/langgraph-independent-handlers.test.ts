import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AgentInspectCallback } from "../src/agent-inspect-callback.js";

const langgraphAvailable = await import("@langchain/langgraph")
  .then(() => true)
  .catch(() => false);

describe.runIf(langgraphAvailable)("LangGraph independent handlers", () => {
  let traceDir: string;

  beforeEach(async () => {
    traceDir = path.join(os.tmpdir(), `agent-inspect-lg-handlers-${Date.now()}`);
    await mkdir(traceDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(traceDir, { recursive: true, force: true });
  });

  it.each([false, true] as const)(
    "writes three distinct successful runs when each overlapping invoke owns a handler (stream=%s)",
    async (stream) => {
      let arrivals = 0;
      let release!: () => void;
      const barrier = new Promise<void>((resolve) => {
        release = resolve;
      });
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("barrier timed out")), 12000);
      });
      const State = Annotation.Root({ n: Annotation<number>() });
      const graph = new StateGraph(State)
        .addNode("local_step", async (state) => {
          if (++arrivals === 3) release();
          await Promise.race([barrier, timeout]);
          return { n: state.n + 10 };
        })
        .addEdge(START, "local_step")
        .addEdge("local_step", END)
        .compile();

      const handlers = [0, 1, 2].map(
        () =>
          new AgentInspectCallback({
            traceDir,
            stream,
            persist: true,
            silent: true,
          }),
      );

      try {
        const outputs = await Promise.all(
          [0, 1, 2].map((n) =>
            graph.invoke({ n }, { runName: `graph_${n}`, callbacks: [handlers[n]!] }),
          ),
        );
        expect(outputs.map((state) => state.n)).toEqual([10, 11, 12]);
      } finally {
        if (timer) clearTimeout(timer);
        for (const handler of handlers) {
          await handler.flush();
          await handler.close();
        }
      }

      const files = (await readdir(traceDir)).filter((file) => file.endsWith(".jsonl"));
      expect(files).toHaveLength(3);

      const runIds = new Set<string>();
      const names = new Set<string>();
      for (const file of files) {
        const events = (await readFile(path.join(traceDir, file), "utf8"))
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as { kind?: string; status?: string; runId?: string; name?: string });
        const completed = events.filter((event) => event.kind === "RUN" && event.status !== "running");
        expect(completed).toHaveLength(1);
        expect(completed[0]?.status).toBe("ok");
        for (const event of events) {
          if (event.runId) runIds.add(event.runId);
          if (typeof event.name === "string" && /^graph_[012]$/.test(event.name.replace(/^chain:/, ""))) {
            names.add(event.name.replace(/^chain:/, ""));
          }
        }
      }
      expect(runIds.size).toBe(3);
      expect([...names].sort()).toEqual(["graph_0", "graph_1", "graph_2"]);
    },
  );
});

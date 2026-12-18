import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, beforeEach, afterEach } from "vitest";

import type { TokenMetadata, TraceEvent } from "../src/types.js";
import { extractMetadata, buildRunSummary } from "../src/trace-metadata.js";

const ts = 1_700_000_000_000;
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

function runStarted(runId = "run_a", name = "n"): TraceEvent {
  return {
    schemaVersion: "0.1",
    event: "run_started",
    timestamp: ts,
    runId,
    name,
    startTime: ts,
  };
}

function runCompleted(runId = "run_a", status: "success" | "error" = "success"): TraceEvent {
  return {
    schemaVersion: "0.1",
    event: "run_completed",
    timestamp: ts + 10,
    runId,
    status,
    endTime: ts + 10,
    durationMs: 10,
    ...(status === "error" ? { error: { message: "boom" } } : {}),
  } as TraceEvent;
}

function stepStarted(
  runId: string,
  stepId: string,
  type: any,
  parentId?: string,
  tokens?: TokenMetadata,
): TraceEvent {
  return {
    schemaVersion: "0.1",
    event: "step_started",
    timestamp: ts + 1,
    runId,
    stepId,
    parentId,
    name: stepId,
    type,
    startTime: ts + 1,
    ...(tokens !== undefined ? { metadata: { tokens } } : {}),
  };
}

function stepCompleted(runId: string, stepId: string, status: "success" | "error", durationMs = 5): TraceEvent {
  return {
    schemaVersion: "0.1",
    event: "step_completed",
    timestamp: ts + 6,
    runId,
    stepId,
    status,
    endTime: ts + 6,
    durationMs,
    ...(status === "error" ? { error: { message: "x" } } : {}),
  } as TraceEvent;
}

describe("extractMetadata", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-meta-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("extracts successful run metadata from run_started + run_completed", async () => {
    const fp = path.join(dir, "run_a.jsonl");
    const lines = [runStarted("run_a", "hello"), runCompleted("run_a", "success")]
      .map((e) => JSON.stringify(e))
      .join("\n");
    await writeFile(fp, `${lines}\n`, "utf8");

    const meta = await extractMetadata(fp);
    expect(meta.runId).toBe("run_a");
    expect(meta.name).toBe("hello");
    expect(meta.status).toBe("success");
    expect(meta.eventCount).toBe(2);
    expect(meta.durationMs).toBe(10);
    expect(meta.fileSize).toBeGreaterThan(0);
    expect(meta.createdAt).toBeInstanceOf(Date);
  });

  it("extracts failed run metadata from run_completed status error", async () => {
    const fp = path.join(dir, "run_a.jsonl");
    const lines = [runStarted("run_a", "hello"), runCompleted("run_a", "error")]
      .map((e) => JSON.stringify(e))
      .join("\n");
    await writeFile(fp, `${lines}\n`, "utf8");

    const meta = await extractMetadata(fp);
    expect(meta.status).toBe("error");
  });

  it("marks error when a step_completed is error and run_completed is missing", async () => {
    const fp = path.join(dir, "run_a.jsonl");
    const events = [
      runStarted("run_a", "hello"),
      stepStarted("run_a", "s1", "tool"),
      stepCompleted("run_a", "s1", "error"),
    ];
    await writeFile(fp, `${events.map((e) => JSON.stringify(e)).join("\n")}\n`, "utf8");

    const meta = await extractMetadata(fp);
    expect(meta.status).toBe("error");
  });

  it("marks running when run_started exists but run_completed missing and no error steps", async () => {
    const fp = path.join(dir, "run_a.jsonl");
    const events = [runStarted("run_a", "hello"), stepStarted("run_a", "s1", "logic")];
    await writeFile(fp, `${events.map((e) => JSON.stringify(e)).join("\n")}\n`, "utf8");

    const meta = await extractMetadata(fp);
    expect(meta.status).toBe("running");
  });

  it("uses filename as runId fallback when runId not present on any valid events", async () => {
    const fp = path.join(dir, "run_from_file.jsonl");
    // A valid trace event requires runId, so we only write malformed/blank lines.
    await writeFile(fp, `{"not":"an event"}\n`, "utf8");
    const meta = await extractMetadata(fp);
    expect(meta.runId).toBe("run_from_file");
    expect(meta.eventCount).toBe(0);
    expect(meta.status).toBe("unknown");
  });

  it("skips malformed lines", async () => {
    const fp = path.join(dir, "run_a.jsonl");
    await writeFile(
      fp,
      `${JSON.stringify(runStarted("run_a", "hello"))}\n{bad json}\n${JSON.stringify(runCompleted("run_a", "success"))}\n`,
      "utf8",
    );
    const meta = await extractMetadata(fp);
    expect(meta.eventCount).toBe(2);
    expect(meta.status).toBe("success");
  });

  it("extracts equivalent metadata from native v0.1 and v0.2 fixtures", async () => {
    const v01 = await extractMetadata(
      path.join(repoRoot, "fixtures/traces/dual-format-parity.jsonl"),
    );
    const v02 = await extractMetadata(
      path.join(repoRoot, "fixtures/traces-v0.2/dual-format-parity.jsonl"),
    );

    for (const meta of [v01, v02]) {
      expect(meta.runId).toBe("run_dual_format_parity");
      expect(meta.name).toBe("dual-format-parity");
      expect(meta.status).toBe("success");
      expect(meta.startedAt).toBe(1_700_000_100_000);
      expect(meta.endedAt).toBe(1_700_000_101_000);
      expect(meta.durationMs).toBe(1000);
    }
    expect(v01.eventCount).toBe(4);
    expect(v02.eventCount).toBe(2);
  });

  it("preserves explicit terminal unknown status from final RUN row over step errors", async () => {
    const file = path.join(dir, "abandoned-with-error.jsonl");
    const rows = [
      {
        schemaVersion: "0.2",
        eventId: "r-start",
        runId: "run_abandoned",
        kind: "RUN",
        name: "checkout",
        status: "running",
        timestamp: "2026-09-14T00:00:00.000Z",
        startedAt: "2026-09-14T00:00:00.000Z",
        confidence: "explicit",
        source: { type: "manual" },
      },
      {
        schemaVersion: "0.2",
        eventId: "t-err",
        runId: "run_abandoned",
        kind: "TOOL",
        name: "pay",
        status: "error",
        timestamp: "2026-09-14T00:00:00.200Z",
        startedAt: "2026-09-14T00:00:00.100Z",
        endedAt: "2026-09-14T00:00:00.200Z",
        durationMs: 100,
        confidence: "explicit",
        source: { type: "manual" },
        error: { message: "denied" },
      },
      {
        schemaVersion: "0.2",
        eventId: "r-end",
        runId: "run_abandoned",
        kind: "RUN",
        name: "checkout",
        status: "unknown",
        timestamp: "2026-09-14T00:00:00.500Z",
        startedAt: "2026-09-14T00:00:00.000Z",
        endedAt: "2026-09-14T00:00:00.500Z",
        durationMs: 500,
        confidence: "explicit",
        source: { type: "manual" },
        attributes: { lifecycle: "abandoned-close" },
      },
    ];
    await writeFile(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf-8");

    const meta = await extractMetadata(file);
    expect(meta.runId).toBe("run_abandoned");
    expect(meta.status).toBe("unknown");
    expect(meta.durationMs).toBe(500);
    expect(meta.endedAt).toBe(Date.parse("2026-09-14T00:00:00.500Z"));
  });

  it("keeps step error status for open runs without terminal unknown RUN row", async () => {
    const file = path.join(dir, "open-with-error.jsonl");
    const rows = [
      {
        schemaVersion: "0.2",
        eventId: "r-start",
        runId: "run_open_err",
        kind: "RUN",
        name: "checkout",
        status: "running",
        timestamp: "2026-09-14T00:00:00.000Z",
        startedAt: "2026-09-14T00:00:00.000Z",
        confidence: "explicit",
        source: { type: "manual" },
      },
      {
        schemaVersion: "0.2",
        eventId: "t-err",
        runId: "run_open_err",
        kind: "TOOL",
        name: "pay",
        status: "error",
        timestamp: "2026-09-14T00:00:00.200Z",
        startedAt: "2026-09-14T00:00:00.100Z",
        endedAt: "2026-09-14T00:00:00.200Z",
        durationMs: 100,
        confidence: "explicit",
        source: { type: "manual" },
        error: { message: "denied" },
      },
    ];
    await writeFile(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf-8");

    const meta = await extractMetadata(file);
    expect(meta.status).toBe("error");
  });

  it("keeps success when parent completed ok after a handled child error", async () => {
    const file = path.join(dir, "handled-child.jsonl");
    const rows = [
      {
        schemaVersion: "0.2",
        eventId: "r-start",
        runId: "run_handled",
        kind: "RUN",
        name: "checkout",
        status: "running",
        timestamp: "2026-09-14T00:00:00.000Z",
        startedAt: "2026-09-14T00:00:00.000Z",
        confidence: "explicit",
        source: { type: "manual" },
      },
      {
        schemaVersion: "0.2",
        eventId: "t-err",
        runId: "run_handled",
        kind: "TOOL",
        name: "pay",
        status: "error",
        timestamp: "2026-09-14T00:00:00.200Z",
        durationMs: 100,
        confidence: "explicit",
        source: { type: "manual" },
      },
      {
        schemaVersion: "0.2",
        eventId: "r-ok",
        runId: "run_handled",
        kind: "RUN",
        name: "checkout",
        status: "ok",
        timestamp: "2026-09-14T00:00:00.300Z",
        endedAt: "2026-09-14T00:00:00.300Z",
        durationMs: 300,
        confidence: "explicit",
        source: { type: "manual" },
      },
    ];
    await writeFile(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf-8");

    const meta = await extractMetadata(file);
    expect(meta.status).toBe("success");
    expect(meta.durationMs).toBe(300);
  });

  it("keeps running status for an open trace without errors", async () => {
    const file = path.join(dir, "open-running.jsonl");
    const rows = [
      {
        schemaVersion: "0.2",
        eventId: "r-start",
        runId: "run_open",
        kind: "RUN",
        name: "checkout",
        status: "running",
        timestamp: "2026-09-14T00:00:00.000Z",
        startedAt: "2026-09-14T00:00:00.000Z",
        confidence: "explicit",
        source: { type: "manual" },
      },
    ];
    await writeFile(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf-8");

    const meta = await extractMetadata(file);
    expect(meta.status).toBe("running");
  });
});

describe("buildRunSummary", () => {
  it("counts step types and finds longestStep and maxDepth", () => {
    const runId = "run_a";
    const events: TraceEvent[] = [
      runStarted(runId, "r"),
      stepStarted(runId, "root", "logic"),
      stepStarted(runId, "tool1", "tool", "root"),
      stepCompleted(runId, "tool1", "success", 50),
      stepStarted(runId, "llm1", "llm", "tool1"),
      stepCompleted(runId, "llm1", "error", 10),
      stepCompleted(runId, "root", "success", 5),
      runCompleted(runId, "success"),
    ];

    const s = buildRunSummary(events);
    expect(s.runId).toBe(runId);
    expect(s.status).toBe("success");
    expect(s.totalSteps).toBe(3);
    expect(s.toolSteps).toBe(1);
    expect(s.llmSteps).toBe(1);
    expect(s.logicSteps).toBe(1);
    expect(s.errorSteps).toBe(1);
    expect(s.maxDepth).toBe(2);
    expect(s.longestStep?.name).toBe("tool1");
    expect(s.longestStep?.durationMs).toBe(50);
  });

  it("handles self-parent cycles without overflowing", () => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "cycle-a", "logic", "cycle-a"),
      runCompleted(),
    ];

    const summary = buildRunSummary(events);

    expect(summary.totalSteps).toBe(1);
    expect(summary.maxDepth).toBe(0);
  });

  it("handles two-step parent cycles without overflowing", () => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "cycle-a", "logic", "cycle-b"),
      stepStarted("run_a", "cycle-b", "logic", "cycle-a"),
      runCompleted(),
    ];

    const summary = buildRunSummary(events);

    expect(summary.totalSteps).toBe(2);
    expect(summary.maxDepth).toBe(0);
  });

  it("handles three-step parent cycles without overflowing", () => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "cycle-a", "logic", "cycle-b"),
      stepStarted("run_a", "cycle-b", "logic", "cycle-c"),
      stepStarted("run_a", "cycle-c", "logic", "cycle-a"),
      runCompleted(),
    ];

    const summary = buildRunSummary(events);

    expect(summary.totalSteps).toBe(3);
    expect(summary.maxDepth).toBe(0);
  });

  it("preserves descendant depth above a cyclic ancestry boundary", () => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "grandchild", "logic", "child"),
      stepStarted("run_a", "child", "logic", "cycle-a"),
      stepStarted("run_a", "cycle-a", "logic", "cycle-b"),
      stepStarted("run_a", "cycle-b", "logic", "cycle-a"),
      runCompleted(),
    ];

    const summary = buildRunSummary(events);

    expect(summary.totalSteps).toBe(4);
    expect(summary.maxDepth).toBe(2);
  });

  it("preserves descendant depth after a cyclic boundary is cached", () => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "cycle-a", "logic", "cycle-b"),
      stepStarted("run_a", "cycle-b", "logic", "cycle-a"),
      stepStarted("run_a", "child", "logic", "cycle-a"),
      stepStarted("run_a", "grandchild", "logic", "child"),
      runCompleted(),
    ];

    const summary = buildRunSummary(events);

    expect(summary.totalSteps).toBe(4);
    expect(summary.maxDepth).toBe(2);
  });

  it("isolates cyclic ancestry from valid depth calculation", () => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "root", "logic"),
      stepStarted("run_a", "tool", "tool", "root"),
      stepStarted("run_a", "llm", "llm", "tool"),
      stepStarted("run_a", "cycle-a", "logic", "cycle-b"),
      stepStarted("run_a", "cycle-b", "logic", "cycle-a"),
      runCompleted(),
    ];

    const summary = buildRunSummary(events);

    expect(summary.totalSteps).toBe(5);
    expect(summary.maxDepth).toBe(2);
  });

  it("preserves the max-depth cap for deeply nested traces", () => {
    const runId = "run_deep";
    const deepestStep = 20_000;
    const steps = Array.from({ length: deepestStep + 1 }, (_, index) => {
      const depth = deepestStep - index;

      return stepStarted(
        runId,
        `step-${depth}`,
        "logic",
        depth === 0 ? undefined : `step-${depth - 1}`,
      );
    });

    const summary = buildRunSummary([
      runStarted(runId),
      ...steps,
      runCompleted(runId),
    ]);

    expect(summary.totalSteps).toBe(deepestStep + 1);
    expect(summary.maxDepth).toBe(1000);
  });

  it.each([
    ["missing", undefined],
    ["blank", "   "],
    ["unknown", "missing-step"],
  ])("keeps %s parents at the root depth boundary", (_case, parentId) => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "root", "logic", parentId),
      runCompleted(),
    ];

    expect(buildRunSummary(events).maxDepth).toBe(0);
  });

  it("aggregates supplied and derived totals without adding cached twice", () => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "llm1", "llm", undefined, {
        input: 10,
        output: 5,
        total: 20,
        cached: 2,
      }),
      stepStarted("run_a", "llm2", "llm", undefined, {
        input: 3,
        output: 2,
        cached: 1,
      }),
      runCompleted(),
    ];

    expect(buildRunSummary(events).totalTokens).toEqual({
      input: 13,
      output: 7,
      total: 25,
      cached: 3,
    });
  });

  it("omits aggregate total when partial usage cannot resolve every step", () => {
    const events: TraceEvent[] = [
      runStarted(),
      stepStarted("run_a", "partial-input", "llm", undefined, { input: 4 }),
      stepStarted("run_a", "known-total", "llm", undefined, { total: 10 }),
      runCompleted(),
    ];

    expect(buildRunSummary(events).totalTokens).toEqual({
      input: 4,
      output: 0,
    });
  });
});

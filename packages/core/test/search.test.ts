import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { extractMetadata } from "../src/trace-metadata.js";
import { parseDurationFilter, searchTraces } from "../src/search.js";

const fixturesDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../fixtures/traces",
);
const fixturesV02Dir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../fixtures/traces-v0.2",
);

describe("searchTraces", () => {
  it("parses duration filters", () => {
    expect(parseDurationFilter(">5s")).toEqual({ op: ">", ms: 5000 });
  });

  it("finds error runs by status", async () => {
    const metas = [
      await extractMetadata(path.join(fixturesDir, "minimal-error.jsonl")),
    ];
    const results = await searchTraces(metas, {
      traceDir: fixturesDir,
      status: "error",
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((r) => r.runId === "minimal-error")).toBe(true);
  });

  it("applies --name and --status conjunctively at run level (#323)", async () => {
    const metas = [
      await extractMetadata(path.join(fixturesDir, "minimal-error.jsonl")),
      await extractMetadata(path.join(fixturesDir, "minimal-success.jsonl")),
    ];
    const mismatched = await searchTraces(metas, {
      traceDir: fixturesDir,
      name: "definitely_not_matching_xyz",
      status: "error",
    });
    expect(mismatched).toEqual([]);

    const matched = await searchTraces(metas, {
      traceDir: fixturesDir,
      name: "minimal-error",
      status: "error",
    });
    expect(matched.some((r) => r.runId === "minimal-error")).toBe(true);
    expect(
      matched.every(
        (r) =>
          r.runStatus === "error" &&
          (r.runName ?? r.runId).toLowerCase().includes("minimal-error"),
      ),
    ).toBe(true);
  });

  it("finds tool steps by type", async () => {
    const metas = [
      await extractMetadata(path.join(fixturesDir, "tool-with-io.jsonl")),
    ];
    const results = await searchTraces(metas, {
      traceDir: fixturesDir,
      kind: "tool",
    });
    expect(results.some((r) => r.stepType === "tool")).toBe(true);
  });

  it("filters by duration comparator", async () => {
    const metas = [
      await extractMetadata(path.join(fixturesDir, "tool-with-io.jsonl")),
    ];
    const results = await searchTraces(metas, {
      traceDir: fixturesDir,
      duration: ">50ms",
    });
    expect(results.length).toBeGreaterThan(0);
  });

  it("returns deterministic ordering", async () => {
    const metas = await Promise.all(
      ["minimal-success.jsonl", "minimal-error.jsonl"].map((f) =>
        extractMetadata(path.join(fixturesDir, f)),
      ),
    );
    const a = await searchTraces(metas, { traceDir: fixturesDir, limit: 10 });
    const b = await searchTraces(metas, { traceDir: fixturesDir, limit: 10 });
    expect(a).toEqual(b);
  });

  it("matches v0.1 and v0.2 step searches using exact file paths", async () => {
    const v01Meta = await extractMetadata(
      path.join(fixturesDir, "dual-format-parity.jsonl"),
    );
    const v02Meta = await extractMetadata(
      path.join(fixturesV02Dir, "dual-format-parity.jsonl"),
    );
    const options = {
      status: "success" as const,
      kind: "tool",
      tool: "fixture-search",
      duration: ">=500ms",
    };

    const v01 = await searchTraces([v01Meta], {
      traceDir: fixturesDir,
      ...options,
    });
    const v02 = await searchTraces([v02Meta], {
      traceDir: fixturesV02Dir,
      ...options,
    });

    for (const results of [v01, v02]) {
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        runId: "run_dual_format_parity",
        runName: "dual-format-parity",
        runStatus: "success",
        stepName: "fixture-search",
        stepType: "tool",
        durationMs: 500,
      });
    }
  });

  it("matches only unfinished steps when status is running with step filters", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ai-search-running-"));
    try {
      const tracePath = path.join(tmpDir, "running.jsonl");
      const lines = [
        JSON.stringify({
          schemaVersion: "0.1",
          event: "run_started",
          runId: "run_active",
          name: "active-run",
          timestamp: 1700000001000,
          startTime: 1700000001000,
        }),
        JSON.stringify({
          schemaVersion: "0.1",
          event: "step_started",
          runId: "run_active",
          stepId: "step_done",
          name: "tool:done",
          type: "tool",
          timestamp: 1700000001010,
          startTime: 1700000001010,
        }),
        JSON.stringify({
          schemaVersion: "0.1",
          event: "step_completed",
          runId: "run_active",
          stepId: "step_done",
          status: "success",
          endTime: 1700000001130,
          durationMs: 120,
          timestamp: 1700000001130,
        }),
        JSON.stringify({
          schemaVersion: "0.1",
          event: "step_started",
          runId: "run_active",
          stepId: "step_pending",
          name: "tool:pending",
          type: "tool",
          timestamp: 1700000001200,
          startTime: 1700000001200,
        }),
      ];
      await fs.writeFile(tracePath, lines.join("\n") + "\n", "utf-8");

      const meta = await extractMetadata(tracePath);
      const results = await searchTraces([meta], {
        traceDir: tmpDir,
        status: "running",
        kind: "tool",
      });
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        runId: "run_active",
        runStatus: "running",
        stepId: "step_pending",
        stepName: "tool:pending",
        stepType: "tool",
      });
      expect(results[0]?.durationMs).toBeUndefined();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});


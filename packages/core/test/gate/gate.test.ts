import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  loadSessionRunRecords,
  loadTraceMetadataList,
  renderGateGithubAnnotations,
  renderGateGithubStepSummary,
  renderGateJUnit,
  renderGateReport,
  runGate,
  TraceDirectory,
} from "../../src/entries/advanced.js";

async function loadFixtureRuns(fixtureDir: string) {
  const td = new TraceDirectory({ dir: fixtureDir });
  const files = await td.list();
  const metas = await loadTraceMetadataList(fixtureDir, files, (fileName) =>
    td.getPath(fileName),
  );
  return loadSessionRunRecords(metas);
}

describe("gate engine", () => {
  it("passes suite-driven gate on outcome fixture", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const suitePath = path.join(repoRoot, "fixtures/configs/outcome-suite.suite.json");
    const result = await runGate([], { suitePath, cwd: repoRoot });
    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.checks.some((check) => check.id === "suite" && check.ok)).toBe(true);
  });

  it("fails threshold gate on high error-rate cohort", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const fixtureDir = path.join(repoRoot, "fixtures/cohorts/before-after");
    const runs = await loadFixtureRuns(fixtureDir);
    const result = await runGate(runs, {
      traceDir: fixtureDir,
      maxErrorRate: 5,
      forbidTools: ["deleteAccount"],
    });
    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.checks.some((check) => check.id === "maxErrorRate" && !check.ok)).toBe(true);
    expect(result.checks.some((check) => check.id === "forbidTool" && !check.ok)).toBe(true);
  });

  it("returns exit 2 for missing gate rules", async () => {
    const result = await runGate([], {});
    expect(result.exitCode).toBe(2);
    expect(result.diagnostics.length).toBeGreaterThan(0);
  });

  it("returns exit 2 for invalid max error rate above 100", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const fixtureDir = path.join(repoRoot, "fixtures/cohorts/before-after");
    const runs = await loadFixtureRuns(fixtureDir);
    const result = await runGate(runs, {
      traceDir: fixtureDir,
      maxErrorRate: 150,
    });
    expect(result.exitCode).toBe(2);
    expect(result.diagnostics.some((item) => item.includes("at most 100"))).toBe(true);
  });

  it("renders junit and github step summary deterministically", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const suitePath = path.join(repoRoot, "fixtures/configs/outcome-suite.suite.json");
    const result = await runGate([], { suitePath, cwd: repoRoot });
    const junit = renderGateJUnit(result);
    const github = renderGateGithubStepSummary(result);
    expect(junit).toContain('<?xml version="1.0"');
    expect(junit).toContain("agent-inspect-gate");
    expect(github).toContain("AgentInspect gate: PASS");
    expect(github).toContain("| Check | Status | Details |");
  });

  it("renders compact json and github annotations for failures", async () => {
    const compact = renderGateReport(
      {
        ok: false,
        exitCode: 1,
        runCount: 1,
        checks: [
          {
            id: "forbidTool",
            name: "forbidTool:deleteAccount",
            ok: false,
            message: "Tool deleteAccount appeared",
          },
        ],
        diagnostics: [],
      },
      { format: "json-compact" },
    );
    expect(compact).toContain('"ok":false');
    expect(compact).not.toContain("\n");
    const annotations = renderGateGithubAnnotations({
      ok: false,
      exitCode: 1,
      runCount: 1,
      checks: [
        {
          id: "forbidTool",
          name: "forbidTool:deleteAccount",
          ok: false,
          message: "Tool deleteAccount appeared",
        },
      ],
      diagnostics: [],
    });
    expect(annotations).toContain("::error title=forbidTool:deleteAccount::");
  });
});

describe("gate observation evidence binding (P1-1)", () => {
  function multiRunLines(order: "ab" | "ba"): string[] {
    const runA = [
      JSON.stringify({
        schemaVersion: "0.1",
        event: "run_started",
        timestamp: 1_700_000_001_000,
        runId: "run-a",
        name: "run-a",
        startTime: 1_700_000_001_000,
      }),
      JSON.stringify({
        schemaVersion: "0.1",
        event: "run_completed",
        timestamp: 1_700_000_001_020,
        runId: "run-a",
        status: "success",
        endTime: 1_700_000_001_020,
        durationMs: 20,
      }),
    ];
    const runB = [
      JSON.stringify({
        schemaVersion: "0.1",
        event: "run_started",
        timestamp: 1_700_000_002_000,
        runId: "run-b",
        name: "run-b",
        startTime: 1_700_000_002_000,
      }),
      JSON.stringify({
        schemaVersion: "0.1",
        event: "outcome_observed",
        timestamp: 1_700_000_002_015,
        runId: "run-b",
        outcomeId: "run-b-answerReady",
        name: "answerReady",
        expectation: "answerReady",
        status: "passed",
        method: "custom",
        observedAt: 1_700_000_002_015,
      }),
      JSON.stringify({
        schemaVersion: "0.1",
        event: "run_completed",
        timestamp: 1_700_000_002_020,
        runId: "run-b",
        status: "success",
        endTime: 1_700_000_002_020,
        durationMs: 20,
      }),
    ];
    return order === "ab" ? [...runA, ...runB] : [...runB, ...runA];
  }

  it("scopes requireObservations per internal run for both file orders", async () => {
    for (const order of ["ab", "ba"] as const) {
      const dir = await mkdtemp(path.join(os.tmpdir(), `gate-obs-${order}-`));
      try {
        const filePath = path.join(dir, "combined.jsonl");
        await writeFile(filePath, `${multiRunLines(order).join("\n")}\n`, "utf-8");
        const result = await runGate(
          [{ runId: "run-a", status: "success", filePath }],
          { traceDir: dir, requireObservations: ["answerReady"] },
        );
        const byRun = new Map(
          result.checks
            .filter((check) => check.id === "requireObservation")
            .map((check) => [check.runId, check]),
        );
        expect(byRun.get("run-a")?.ok).toBe(false);
        expect(byRun.get("run-a")?.actual).toBe("missing");
        expect(byRun.get("run-b")?.ok).toBe(true);
        expect(byRun.get("run-b")?.actual).toBe("passed");
        expect(result.ok).toBe(false);
        expect(result.exitCode).toBe(1);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  it("loads threshold runs from suite tracesDir when caller passes none", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "gate-suite-traces-"));
    try {
      const traces = path.join(dir, "traces");
      await writeFile(
        path.join(dir, "suite.json"),
        JSON.stringify({
          name: "suite-dir",
          traces: "./traces",
          checks: { select: ["run.status"] },
          cases: [{ id: "ok", runId: "ok-run" }],
        }),
        "utf-8",
      );
      await mkdir(traces, { recursive: true });
      await writeFile(
        path.join(traces, "ok-run.jsonl"),
        `${[
          JSON.stringify({
            schemaVersion: "0.1",
            event: "run_started",
            timestamp: 1_700_000_001_000,
            runId: "ok-run",
            name: "ok-run",
            startTime: 1_700_000_001_000,
          }),
          JSON.stringify({
            schemaVersion: "0.1",
            event: "outcome_observed",
            timestamp: 1_700_000_001_015,
            runId: "ok-run",
            outcomeId: "ok-answer",
            name: "answerReady",
            expectation: "answerReady",
            status: "failed",
            method: "custom",
            observedAt: 1_700_000_001_015,
          }),
          JSON.stringify({
            schemaVersion: "0.1",
            event: "run_completed",
            timestamp: 1_700_000_001_020,
            runId: "ok-run",
            status: "success",
            endTime: 1_700_000_001_020,
            durationMs: 20,
          }),
        ].join("\n")}\n`,
        "utf-8",
      );

      const result = await runGate([], {
        suitePath: path.join(dir, "suite.json"),
        cwd: dir,
        requireObservations: ["answerReady"],
      });
      expect(result.traceDir).toBe(traces);
      expect(result.ok).toBe(false);
      expect(result.exitCode).toBe(1);
      expect(
        result.checks.some(
          (check) =>
            check.id === "requireObservation" &&
            check.runId === "ok-run" &&
            check.actual === "failed",
        ),
      ).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("returns ok:false with exit 3 when threshold directory has no runs", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "gate-empty-threshold-"));
    try {
      const traces = path.join(dir, "traces");
      const empty = path.join(dir, "empty");
      await mkdir(traces, { recursive: true });
      await mkdir(empty, { recursive: true });
      await writeFile(
        path.join(dir, "suite.json"),
        JSON.stringify({
          name: "suite-empty-threshold",
          traces: "./traces",
          checks: { select: ["run.status"] },
          cases: [{ id: "ok", runId: "ok-run" }],
        }),
        "utf-8",
      );
      await writeFile(
        path.join(traces, "ok-run.jsonl"),
        `${[
          JSON.stringify({
            schemaVersion: "0.1",
            event: "run_started",
            timestamp: 1_700_000_001_000,
            runId: "ok-run",
            name: "ok-run",
            startTime: 1_700_000_001_000,
          }),
          JSON.stringify({
            schemaVersion: "0.1",
            event: "run_completed",
            timestamp: 1_700_000_001_020,
            runId: "ok-run",
            status: "success",
            endTime: 1_700_000_001_020,
            durationMs: 20,
          }),
        ].join("\n")}\n`,
        "utf-8",
      );

      const result = await runGate([], {
        suitePath: path.join(dir, "suite.json"),
        cwd: dir,
        traceDir: empty,
        requireObservations: ["answerReady"],
      });
      expect(result.ok).toBe(false);
      expect(result.exitCode).toBe(3);
      expect(result.diagnostics.some((item) => item.includes("No trace runs"))).toBe(
        true,
      );
      expect(result.checks.some((check) => check.id === "suite" && check.ok)).toBe(
        true,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

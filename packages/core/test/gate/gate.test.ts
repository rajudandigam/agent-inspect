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

describe("gate per-internal-run threshold aggregation (Task B)", () => {
  function makeV01Run(input: {
    runId: string;
    error: boolean;
    durationMs: number;
    tool?: string;
    ready?: boolean;
    startTime: number;
  }): string {
    const common = { schemaVersion: "0.1", runId: input.runId };
    const rows: unknown[] = [
      {
        ...common,
        event: "run_started",
        name: input.runId,
        timestamp: input.startTime,
        startTime: input.startTime,
      },
    ];
    if (input.tool) {
      rows.push(
        {
          ...common,
          event: "step_started",
          type: "tool",
          name: input.tool,
          stepId: `${input.runId}-tool`,
          timestamp: input.startTime + 1,
          startTime: input.startTime + 1,
        },
        {
          ...common,
          event: "step_completed",
          stepId: `${input.runId}-tool`,
          status: "success",
          timestamp: input.startTime + 2,
          endTime: input.startTime + 2,
          durationMs: 1,
        },
      );
    }
    if (input.ready) {
      rows.push({
        ...common,
        event: "outcome_observed",
        outcomeId: `${input.runId}-ready`,
        name: "ready",
        status: "passed",
        expectation: "fixture",
        method: "custom",
        observedAt: input.startTime + 3,
        timestamp: input.startTime + 3,
      });
    }
    rows.push({
      ...common,
      event: "run_completed",
      status: input.error ? "error" : "success",
      timestamp: input.startTime + input.durationMs,
      endTime: input.startTime + input.durationMs,
      durationMs: input.durationMs,
      ...(input.error ? { error: { message: "synthetic" } } : {}),
    });
    return `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`;
  }

  function makeV02Run(input: {
    runId: string;
    startTime: number;
    durationMs: number;
    status: "ok" | "error";
  }): string {
    const iso = (u: number) => new Date(u).toISOString();
    const common = {
      schemaVersion: "0.2",
      eventId: `${input.runId}-run`,
      kind: "RUN",
      runId: input.runId,
      name: input.runId,
      startedAt: iso(input.startTime),
      confidence: "explicit",
      source: { type: "manual" },
    };
    return `${[
      {
        ...common,
        timestamp: iso(input.startTime),
        status: "running",
        attributes: { legacyEvent: "run_started" },
      },
      {
        ...common,
        timestamp: iso(input.startTime + input.durationMs),
        endedAt: iso(input.startTime + input.durationMs),
        durationMs: input.durationMs,
        status: input.status,
        attributes: { legacyEvent: "run_completed" },
      },
    ]
      .map((r) => JSON.stringify(r))
      .join("\n")}\n`;
  }

  it.each(["split", "joined", "reverse"] as const)(
    "computes 2 runs, 50%% error, p95 1200, and blames only slow in %s layout",
    async (layout) => {
      const dir = await mkdtemp(path.join(os.tmpdir(), `gate-b-${layout}-`));
      try {
        const slow = makeV01Run({
          runId: "slow",
          error: true,
          durationMs: 1200,
          tool: "add_item",
          ready: true,
          startTime: 1_700_000_000_000,
        });
        const fast = makeV01Run({
          runId: "fast",
          error: false,
          durationMs: 20,
          ready: true,
          startTime: 1_700_000_003_000,
        });
        if (layout === "split") {
          await writeFile(path.join(dir, "slow.jsonl"), slow, "utf-8");
          await writeFile(path.join(dir, "fast.jsonl"), fast, "utf-8");
        } else if (layout === "joined") {
          await writeFile(path.join(dir, "both.jsonl"), slow + fast, "utf-8");
        } else {
          await writeFile(path.join(dir, "both.jsonl"), fast + slow, "utf-8");
        }

        const runs = await loadFixtureRuns(dir);
        const strict = await runGate(runs, {
          traceDir: dir,
          maxErrorRate: 25,
          maxP95DurationMs: 100,
          forbidTools: ["add_item"],
          requireObservations: ["ready"],
        });
        expect(strict.runCount).toBe(2);
        expect(strict.ok).toBe(false);
        expect(strict.exitCode).toBe(1);
        expect(strict.checks.find((c) => c.id === "maxErrorRate")?.actual).toBe(50);
        expect(strict.checks.find((c) => c.id === "maxErrorRate")?.ok).toBe(false);
        expect(strict.checks.find((c) => c.id === "maxP95Duration")?.actual).toBe(1200);
        expect(strict.checks.find((c) => c.id === "maxP95Duration")?.ok).toBe(false);
        const toolCheck = strict.checks.find((c) => c.id === "forbidTool");
        expect(toolCheck?.ok).toBe(false);
        expect(toolCheck?.runId).toBe("slow");
        const obsChecks = strict.checks.filter((c) => c.id === "requireObservation");
        expect(obsChecks).toHaveLength(2);
        expect(obsChecks.every((c) => c.ok && c.actual === "passed")).toBe(true);
        expect(obsChecks.map((c) => c.runId).sort()).toEqual(["fast", "slow"]);

        const boundary = await runGate(runs, {
          traceDir: dir,
          maxErrorRate: 50,
          maxP95DurationMs: 1200,
        });
        expect(boundary.runCount).toBe(2);
        expect(boundary.ok).toBe(true);
        expect(boundary.exitCode).toBe(0);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );

  it.each(["joined", "reverse"] as const)(
    "fast observation cannot rescue missing slow observation in %s layout",
    async (layout) => {
      const dir = await mkdtemp(path.join(os.tmpdir(), `gate-b-obs-${layout}-`));
      try {
        const slow = makeV01Run({
          runId: "slow",
          error: false,
          durationMs: 100,
          ready: false,
          startTime: 1_700_000_000_000,
        });
        const fast = makeV01Run({
          runId: "fast",
          error: false,
          durationMs: 20,
          ready: true,
          startTime: 1_700_000_003_000,
        });
        await writeFile(
          path.join(dir, "both.jsonl"),
          layout === "joined" ? slow + fast : fast + slow,
          "utf-8",
        );
        const runs = await loadFixtureRuns(dir);
        const result = await runGate(runs, {
          traceDir: dir,
          requireObservations: ["ready"],
        });
        expect(result.runCount).toBe(2);
        expect(result.ok).toBe(false);
        expect(result.exitCode).toBe(1);
        const byRun = new Map(result.checks.map((c) => [c.runId, c]));
        expect(byRun.get("slow")?.ok).toBe(false);
        expect(byRun.get("slow")?.actual).toBe("missing");
        expect(byRun.get("fast")?.ok).toBe(true);
        expect(byRun.get("fast")?.actual).toBe("passed");
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );

  it("handles single fast and single slow controls", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "gate-b-single-"));
    try {
      const fastDir = path.join(dir, "fast");
      const slowDir = path.join(dir, "slow");
      await mkdir(fastDir, { recursive: true });
      await mkdir(slowDir, { recursive: true });
      await writeFile(
        path.join(fastDir, "fast.jsonl"),
        makeV01Run({ runId: "fast", error: false, durationMs: 20, ready: true, startTime: 1_700_000_000_000 }),
      );
      await writeFile(
        path.join(slowDir, "slow.jsonl"),
        makeV01Run({ runId: "slow", error: true, durationMs: 1200, tool: "add_item", ready: true, startTime: 1_700_000_000_000 }),
      );
      const fastRes = await runGate(await loadFixtureRuns(fastDir), {
        traceDir: fastDir,
        maxErrorRate: 25,
        maxP95DurationMs: 100,
      });
      expect(fastRes.runCount).toBe(1);
      expect(fastRes.ok).toBe(true);
      expect(fastRes.checks.find((c) => c.id === "maxErrorRate")?.actual).toBe(0);
      expect(fastRes.checks.find((c) => c.id === "maxP95Duration")?.actual).toBe(20);

      const slowRes = await runGate(await loadFixtureRuns(slowDir), {
        traceDir: slowDir,
        maxErrorRate: 25,
        maxP95DurationMs: 100,
      });
      expect(slowRes.runCount).toBe(1);
      expect(slowRes.ok).toBe(false);
      expect(slowRes.checks.find((c) => c.id === "maxErrorRate")?.actual).toBe(100);
      expect(slowRes.checks.find((c) => c.id === "maxP95Duration")?.actual).toBe(1200);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("handles v0.2 combined runs with explicit suite trace + decoy dir", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "gate-b-v02-"));
    try {
      const traces = path.join(dir, "traces");
      const decoy = path.join(dir, "decoy");
      await mkdir(traces, { recursive: true });
      await mkdir(decoy, { recursive: true });
      const slow = makeV02Run({ runId: "slow", startTime: 1_700_000_000_000, durationMs: 1200, status: "error" });
      const fast = makeV02Run({ runId: "fast", startTime: 1_700_000_003_000, durationMs: 20, status: "ok" });
      await writeFile(path.join(traces, "both.jsonl"), slow + fast, "utf-8");
      await writeFile(path.join(decoy, "decoy.jsonl"), fast, "utf-8");
      const suitePath = path.join(dir, "suite.json");
      await writeFile(
        suitePath,
        JSON.stringify({
          name: "v02-suite",
          traces,
          cases: [{ id: "positive", runId: "fast", trace: path.join(traces, "both.jsonl") }],
          checks: { select: ["run.status"] },
        }),
      );
      const res = await runGate([], {
        suitePath,
        cwd: dir,
        maxErrorRate: 25,
        maxP95DurationMs: 100,
      });
      expect(res.suiteResult?.cases[0]?.status).toBe("pass");
      expect(res.suiteResult?.cases[0]?.runId).toBe("fast");
      expect(res.runCount).toBe(2);
      expect(res.ok).toBe(false);
      expect(res.exitCode).toBe(1);
      expect(res.checks.find((c) => c.id === "maxErrorRate")?.actual).toBe(50);
      expect(res.checks.find((c) => c.id === "maxP95Duration")?.actual).toBe(1200);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("deduplicates repeated file handles and counts a mixed single run once", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "gate-b-dedup-"));
    try {
      const filePath = path.join(dir, "mixed.jsonl");
      const v01Start = JSON.stringify({
        schemaVersion: "0.1",
        event: "run_started",
        runId: "mixed-1",
        name: "mixed-1",
        timestamp: 1_700_000_000_000,
        startTime: 1_700_000_000_000,
      });
      const v02End = JSON.stringify({
        schemaVersion: "0.2",
        eventId: "mixed-1-end",
        kind: "RUN",
        runId: "mixed-1",
        name: "mixed-1",
        timestamp: new Date(1_700_000_000_050).toISOString(),
        endedAt: new Date(1_700_000_000_050).toISOString(),
        durationMs: 50,
        status: "ok",
        confidence: "explicit",
        source: { type: "manual" },
        attributes: { legacyEvent: "run_completed" },
      });
      await writeFile(filePath, `${v01Start}\n${v02End}\n`, "utf-8");
      const res = await runGate(
        [
          { runId: "mixed-1", status: "success", filePath },
          { runId: "mixed-1", status: "success", filePath },
        ],
        { traceDir: dir, maxErrorRate: 0, maxP95DurationMs: 100 },
      );
      expect(res.runCount).toBe(1);
      expect(res.ok).toBe(true);
      expect(res.checks.find((c) => c.id === "maxP95Duration")?.actual).toBe(50);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("fails with exit 3 on genuine read failure instead of reporting success", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "gate-b-missing-"));
    try {
      const missing = path.join(dir, "does-not-exist.jsonl");
      const res = await runGate(
        [{ runId: "ghost", status: "success", filePath: missing }],
        { traceDir: dir, maxErrorRate: 100 },
      );
      expect(res.ok).toBe(false);
      expect(res.exitCode).toBe(3);
      expect(res.diagnostics.some((d) => d.includes("does-not-exist.jsonl"))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

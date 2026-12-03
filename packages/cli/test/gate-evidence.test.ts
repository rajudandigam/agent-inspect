import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { gateCommand } from "../src/gate.js";

function jsonl(...rows: unknown[]): string {
  return `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;
}

function event(
  eventId: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    schemaVersion: "0.2",
    eventId,
    runId: "run-gate-evidence",
    kind: "TOOL",
    name: "issue_refund",
    status: "ok",
    timestamp: "2026-06-26T00:00:00.000Z",
    confidence: "explicit",
    source: { type: "manual" },
    attributes: { toolName: "issue_refund" },
    ...overrides,
  };
}

describe("gate --evidence-on residual aggregateStatus (#529)", () => {
  let tmp: string;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-gate-ev-"));
    process.exitCode = 0;
  });

  afterEach(async () => {
    process.exitCode = 0;
    vi.restoreAllMocks();
    await rm(tmp, { recursive: true, force: true });
  });

  async function writeRun(dir: string, name: string, rows: unknown[]): Promise<string> {
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${name}.jsonl`);
    await writeFile(file, jsonl(...rows), "utf-8");
    return file;
  }

  function readStatuses(evidenceDir: string): {
    assessment: string | undefined;
    aggregateStatus: string | undefined;
    gateStatus: string | undefined;
  } {
    const evidence = JSON.parse(
      readFileSync(path.join(evidenceDir, "evidence.json"), "utf-8"),
    ) as { assessment?: { status?: string } };
    const checks = JSON.parse(
      readFileSync(path.join(evidenceDir, "check-results.json"), "utf-8"),
    ) as { aggregateStatus?: string; gateStatus?: string };
    return {
      assessment: evidence.assessment?.status,
      aggregateStatus: checks.aggregateStatus,
      gateStatus: checks.gateStatus,
    };
  }

  it("keeps gate pass/fail separate from residual artifact safety", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Gate passes; share-redacted glued OpenAI key leaves residual UNSAFE.
    const unsafeDir = path.join(tmp, "unsafe");
    const glued = "acct_sk-proj-FAKEevalNOTrealKEY000000";
    await writeRun(unsafeDir, "run-unsafe", [
      event("tool-1", {
        runId: "run-unsafe",
        attributes: {
          toolName: "issue_refund",
          paymentRef: glued,
        },
      }),
    ]);
    const unsafeEvidence = path.join(tmp, "ev-unsafe");
    process.exitCode = 0;
    await gateCommand({
      dir: unsafeDir,
      maxErrorRate: "100",
      evidenceOn: "always",
      evidenceDir: unsafeEvidence,
      evidenceProfile: "share",
      json: true,
    });
    expect(process.exitCode ?? 0).toBe(0);
    expect(existsSync(path.join(unsafeEvidence, "evidence.json"))).toBe(true);
    const unsafe = readStatuses(unsafeEvidence);
    expect(unsafe.assessment).toBe("UNSAFE");
    expect(unsafe.aggregateStatus).toBe("UNSAFE");
    expect(unsafe.gateStatus).toBe("pass");

    // Gate fails (forbidden tool); artifact is clean → SAFE.
    const cleanDir = path.join(tmp, "clean");
    await writeRun(cleanDir, "run-clean", [
      event("tool-1", {
        runId: "run-clean",
        attributes: { toolName: "issue_refund" },
      }),
    ]);
    const cleanEvidence = path.join(tmp, "ev-clean");
    process.exitCode = 0;
    await gateCommand({
      dir: cleanDir,
      forbidTool: "issue_refund",
      evidenceOn: "always",
      evidenceDir: cleanEvidence,
      evidenceProfile: "share",
      json: true,
    });
    expect(process.exitCode).toBeGreaterThan(0);
    const clean = readStatuses(cleanEvidence);
    expect(clean.assessment).toBe("SAFE");
    expect(clean.aggregateStatus).toBe("SAFE");
    expect(clean.gateStatus).toBe("fail");

    logSpy.mockRestore();
    errSpy.mockRestore();
  });
});

describe("gate suite directory precedence (P1-2)", () => {
  let tmp: string;
  let previousTraceDir: string | undefined;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-gate-dir-"));
    process.exitCode = 0;
    previousTraceDir = process.env.AGENT_INSPECT_TRACE_DIR;
  });

  afterEach(async () => {
    process.exitCode = 0;
    if (previousTraceDir === undefined) {
      delete process.env.AGENT_INSPECT_TRACE_DIR;
    } else {
      process.env.AGENT_INSPECT_TRACE_DIR = previousTraceDir;
    }
    vi.restoreAllMocks();
    await rm(tmp, { recursive: true, force: true });
  });

  function legacyRun(
    runId: string,
    observation?: { name: string; status: "passed" | "failed" },
  ): string {
    const rows: unknown[] = [
      {
        schemaVersion: "0.1",
        event: "run_started",
        timestamp: 1_700_000_001_000,
        runId,
        name: runId,
        startTime: 1_700_000_001_000,
      },
    ];
    if (observation) {
      rows.push({
        schemaVersion: "0.1",
        event: "outcome_observed",
        timestamp: 1_700_000_001_015,
        runId,
        outcomeId: `${runId}-${observation.name}`,
        name: observation.name,
        expectation: observation.name,
        status: observation.status,
        method: "custom",
        observedAt: 1_700_000_001_015,
      });
    }
    rows.push({
      schemaVersion: "0.1",
      event: "run_completed",
      timestamp: 1_700_000_001_020,
      runId,
      status: "success",
      endTime: 1_700_000_001_020,
      durationMs: 20,
    });
    return jsonl(...rows);
  }

  async function writeSuiteAndTraces(input: {
    suiteDir: string;
    tracesRel: string;
    runId: string;
    observation: { name: string; status: "passed" | "failed" };
  }): Promise<{ suitePath: string; tracesDir: string }> {
    const tracesDir = path.join(input.suiteDir, input.tracesRel);
    await mkdir(tracesDir, { recursive: true });
    await writeFile(
      path.join(tracesDir, `${input.runId}.jsonl`),
      legacyRun(input.runId, input.observation),
      "utf-8",
    );
    const suitePath = path.join(input.suiteDir, "quality.suite.json");
    await writeFile(
      suitePath,
      JSON.stringify({
        name: "quality",
        traces: `./${input.tracesRel}`,
        checks: { select: ["run.status"] },
        cases: [{ id: input.runId, runId: input.runId }],
      }),
      "utf-8",
    );
    return { suitePath, tracesDir };
  }

  it("uses suite tracesDir for thresholds when --dir is omitted", async () => {
    const suiteA = path.join(tmp, "suite-a");
    const defaultB = path.join(tmp, "default-b");
    await mkdir(suiteA, { recursive: true });
    await mkdir(defaultB, { recursive: true });
    const { suitePath } = await writeSuiteAndTraces({
      suiteDir: suiteA,
      tracesRel: "traces",
      runId: "run-a",
      observation: { name: "answerReady", status: "failed" },
    });
    await writeFile(
      path.join(defaultB, "run-b.jsonl"),
      legacyRun("run-b", { name: "answerReady", status: "passed" }),
      "utf-8",
    );
    process.env.AGENT_INSPECT_TRACE_DIR = defaultB;

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await gateCommand({
      suite: suitePath,
      requireObservation: "answerReady",
      json: true,
      cwd: suiteA,
    });
    expect(process.exitCode).toBe(1);
    const payload = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
      ok: boolean;
      exitCode: number;
      traceDir?: string;
      checks: Array<{ id: string; ok: boolean; runId?: string; actual?: string }>;
    };
    expect(payload.ok).toBe(false);
    expect(payload.exitCode).toBe(1);
    expect(payload.traceDir).toBe(path.join(suiteA, "traces"));
    expect(
      payload.checks.some(
        (check) =>
          check.id === "requireObservation" &&
          check.runId === "run-a" &&
          check.actual === "failed",
      ),
    ).toBe(true);
  });

  it("keeps explicit --dir override for thresholds", async () => {
    const suiteA = path.join(tmp, "suite-a");
    const dirB = path.join(tmp, "dir-b");
    await mkdir(suiteA, { recursive: true });
    await mkdir(dirB, { recursive: true });
    const { suitePath } = await writeSuiteAndTraces({
      suiteDir: suiteA,
      tracesRel: "traces",
      runId: "run-a",
      observation: { name: "answerReady", status: "failed" },
    });
    await writeFile(
      path.join(dirB, "run-b.jsonl"),
      legacyRun("run-b", { name: "answerReady", status: "passed" }),
      "utf-8",
    );

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    process.exitCode = 0;
    await gateCommand({
      suite: suitePath,
      dir: dirB,
      requireObservation: "answerReady",
      json: true,
      cwd: suiteA,
    });
    expect(process.exitCode ?? 0).toBe(0);
    const payload = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
      ok: boolean;
      exitCode: number;
      traceDir?: string;
    };
    expect(payload.ok).toBe(true);
    expect(payload.exitCode).toBe(0);
    expect(payload.traceDir).toBe(path.resolve(dirB));
  });

  it("reports ok:false with exit 3 for an empty explicit threshold directory", async () => {
    const suiteA = path.join(tmp, "suite-a");
    const empty = path.join(tmp, "empty");
    await mkdir(suiteA, { recursive: true });
    await mkdir(empty, { recursive: true });
    const { suitePath } = await writeSuiteAndTraces({
      suiteDir: suiteA,
      tracesRel: "traces",
      runId: "run-a",
      observation: { name: "answerReady", status: "passed" },
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await gateCommand({
      suite: suitePath,
      dir: empty,
      requireObservation: "answerReady",
      json: true,
      cwd: suiteA,
    });
    expect(process.exitCode).toBe(3);
    const payload = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
      ok: boolean;
      exitCode: number;
    };
    expect(payload.ok).toBe(false);
    expect(payload.exitCode).toBe(3);
  });
});

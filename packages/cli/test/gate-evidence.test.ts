import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const CLI_BIN = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../dist/index.cjs",
);

interface BuiltGateCheck {
  id: string;
  name: string;
  ok: boolean;
  runId?: string;
  actual?: string | number;
  expected?: string | number;
}

interface BuiltGateOutput {
  ok: boolean;
  exitCode: number;
  runCount: number;
  checks: BuiltGateCheck[];
}

function runBuiltGate(args: string[]): { status: number | null; json: BuiltGateOutput } {
  const res = spawnSync(process.execPath, [CLI_BIN, "gate", ...args, "--json"], {
    encoding: "utf-8",
  });
  expect(res.error).toBeUndefined();
  return {
    status: res.status,
    json: JSON.parse(res.stdout) as BuiltGateOutput,
  };
}

function makeLegacyPolicyRun(input: {
  runId: string;
  status: "success" | "error";
  tool?: string;
  observations: string[];
}): string {
  const t = 1_700_000_000_000;
  const rows: unknown[] = [
    {
      schemaVersion: "0.1",
      event: "run_started",
      runId: input.runId,
      name: input.runId,
      timestamp: t,
      startTime: t,
    },
  ];
  if (input.tool) {
    rows.push(
      {
        schemaVersion: "0.1",
        event: "step_started",
        runId: input.runId,
        type: "tool",
        name: input.tool,
        stepId: `${input.runId}-tool`,
        timestamp: t + 1,
        startTime: t + 1,
      },
      {
        schemaVersion: "0.1",
        event: "step_completed",
        runId: input.runId,
        stepId: `${input.runId}-tool`,
        status: "success",
        timestamp: t + 2,
        endTime: t + 2,
        durationMs: 1,
      },
    );
  }
  input.observations.forEach((obs, idx) => {
    rows.push({
      schemaVersion: "0.1",
      event: "outcome_observed",
      runId: input.runId,
      outcomeId: `${input.runId}-obs-${idx}`,
      name: obs,
      status: "passed",
      expectation: "fixture",
      method: "custom",
      observedAt: t + 3 + idx,
      timestamp: t + 3 + idx,
    });
  });
  rows.push({
    schemaVersion: "0.1",
    event: "run_completed",
    runId: input.runId,
    status: input.status,
    timestamp: t + 10,
    endTime: t + 10,
    durationMs: 10,
    ...(input.status === "error" ? { error: { message: "synthetic" } } : {}),
  });
  return jsonl(...rows);
}

describe("gate repeatable policy options (built CLI)", () => {
  async function withRunDir(
    runId: string,
    status: "success" | "error",
    fn: (dir: string) => void,
  ): Promise<void> {
    const dir = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-gate-flags-"));
    try {
      await writeFile(
        path.join(dir, `${runId}.jsonl`),
        makeLegacyPolicyRun({
          runId,
          status,
          tool: "add_item",
          observations: ["ready", "also-ready"],
        }),
        "utf-8",
      );
      fn(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const forbidCases: Array<[string, string[], string[]]> = [
    ["bad only", ["--forbid-tool", "add_item"], ["add_item"]],
    ["good only", ["--forbid-tool", "other"], ["other"]],
    [
      "bad then good",
      ["--forbid-tool", "add_item", "--forbid-tool", "other"],
      ["add_item", "other"],
    ],
    [
      "good then bad",
      ["--forbid-tool", "other", "--forbid-tool", "add_item"],
      ["other", "add_item"],
    ],
    ["csv", ["--forbid-tool", "add_item,other"], ["add_item", "other"]],
    [
      "mixed csv then extra",
      ["--forbid-tool", "add_item,other", "--forbid-tool", "also-absent"],
      ["add_item", "other", "also-absent"],
    ],
  ];

  const obsCases: Array<[string, string[], string[]]> = [
    ["bad only", ["--require-observation", "missing"], ["missing"]],
    ["good only", ["--require-observation", "ready"], ["ready"]],
    [
      "bad then good",
      ["--require-observation", "missing", "--require-observation", "ready"],
      ["missing", "ready"],
    ],
    [
      "good then bad",
      ["--require-observation", "ready", "--require-observation", "missing"],
      ["ready", "missing"],
    ],
    ["csv", ["--require-observation", "missing,ready"], ["missing", "ready"]],
    [
      "mixed csv then extra",
      [
        "--require-observation",
        "missing,ready",
        "--require-observation",
        "also-ready",
      ],
      ["missing", "ready", "also-ready"],
    ],
  ];

  it.each(["error", "success"] as const)(
    "retains all --forbid-tool values on a %s run",
    async (runStatus) => {
      const runId = runStatus === "error" ? "slow" : "ok-with-tool";
      for (const [_label, cliArgs, expectedNames] of forbidCases) {
        await withRunDir(runId, runStatus, (dir) => {
          const { status, json } = runBuiltGate(["--dir", dir, ...cliArgs]);
          const shouldFail = expectedNames.includes("add_item");
          expect(status).toBe(shouldFail ? 1 : 0);
          expect(json.exitCode).toBe(shouldFail ? 1 : 0);
          expect(json.ok).toBe(!shouldFail);
          expect(json.runCount).toBe(1);
          expect(json.checks).toHaveLength(expectedNames.length);
          expectedNames.forEach((name, idx) => {
            const check = json.checks[idx]!;
            expect(check.id).toBe("forbidTool");
            expect(check.name).toBe(`Forbid tool: ${name}`);
            if (name === "add_item") {
              expect(check.ok).toBe(false);
              expect(check.runId).toBe(runId);
              expect(check.actual).toBe("used");
            } else {
              expect(check.ok).toBe(true);
              expect(check.runId).toBeUndefined();
            }
          });
        });
      }
    },
  );

  it.each(["error", "success"] as const)(
    "retains all --require-observation values on a %s run",
    async (runStatus) => {
      const runId = runStatus === "error" ? "slow" : "ok-with-obs";
      for (const [_label, cliArgs, expectedNames] of obsCases) {
        await withRunDir(runId, runStatus, (dir) => {
          const { status, json } = runBuiltGate(["--dir", dir, ...cliArgs]);
          const shouldFail = expectedNames.includes("missing");
          expect(status).toBe(shouldFail ? 1 : 0);
          expect(json.exitCode).toBe(shouldFail ? 1 : 0);
          expect(json.ok).toBe(!shouldFail);
          expect(json.runCount).toBe(1);
          expect(json.checks).toHaveLength(expectedNames.length);
          expectedNames.forEach((name, idx) => {
            const check = json.checks[idx]!;
            expect(check.id).toBe("requireObservation");
            expect(check.name).toBe(`Require observation: ${name}`);
            expect(check.runId).toBe(runId);
            if (name === "missing") {
              expect(check.ok).toBe(false);
              expect(check.actual).toBe("missing");
            } else {
              expect(check.ok).toBe(true);
              expect(check.actual).toBe("passed");
            }
          });
        });
      }
    },
  );

  it("passes a fully healthy repeated multi-policy invocation", async () => {
    await withRunDir("healthy", "success", (dir) => {
      const { status, json } = runBuiltGate([
        "--dir",
        dir,
        "--forbid-tool",
        "other",
        "--forbid-tool",
        "also-absent",
        "--require-observation",
        "ready",
        "--require-observation",
        "also-ready",
      ]);
      expect(status).toBe(0);
      expect(json.exitCode).toBe(0);
      expect(json.ok).toBe(true);
      expect(json.checks.map((c) => c.name)).toEqual([
        "Forbid tool: other",
        "Forbid tool: also-absent",
        "Require observation: ready",
        "Require observation: also-ready",
      ]);
      expect(json.checks.every((c) => c.ok)).toBe(true);
    });
  });
});

describe("gate multi-run aggregation and artifacts (built CLI)", () => {
  it("writes consistent runCount and blames only slow across joined and reversed files", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-gate-multi-"));
    try {
      const slow = makeLegacyPolicyRun({
        runId: "slow",
        status: "error",
        tool: "add_item",
        observations: ["ready"],
      });
      const fast = makeLegacyPolicyRun({
        runId: "fast",
        status: "success",
        observations: ["ready"],
      });
      for (const [name, content] of [
        ["joined", slow + fast],
        ["reverse", fast + slow],
      ] as const) {
        const dir = path.join(tmp, name);
        const outDir = path.join(tmp, `out-${name}`);
        await mkdir(dir, { recursive: true });
        await writeFile(path.join(dir, "both.jsonl"), content, "utf-8");
        const { status, json } = runBuiltGate([
          "--dir",
          dir,
          "--max-error-rate",
          "25",
          "--forbid-tool",
          "add_item",
          "--output",
          outDir,
        ]);
        expect(status).toBe(1);
        expect(json.runCount).toBe(2);
        expect(json.checks.find((c) => c.id === "maxErrorRate")?.actual).toBe(50);
        expect(json.checks.find((c) => c.id === "forbidTool")?.runId).toBe("slow");
        const saved = JSON.parse(
          readFileSync(path.join(outDir, "gate-results.json"), "utf-8"),
        ) as BuiltGateOutput;
        expect(saved.runCount).toBe(2);
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

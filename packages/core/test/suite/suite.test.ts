import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  loadSuiteConfig,
  normalizeSuiteConfig,
  renderSuiteReportMarkdown,
  resolveSuiteCaseTrace,
  runSuite,
  validateSuiteConfig,
} from "../../src/suite/index.js";

describe("trace suite config", () => {
  it("normalizes a valid config object", () => {
    const config = normalizeSuiteConfig({
      name: "demo",
      traces: "./traces",
      cases: [{ id: "basic", runId: "basic-run" }],
    });
    expect(config.name).toBe("demo");
    expect(config.cases).toHaveLength(1);
  });

  it("rejects duplicate case ids", () => {
    expect(() =>
      normalizeSuiteConfig({
        name: "demo",
        traces: "./traces",
        cases: [
          { id: "dup", runId: "a" },
          { id: "dup", runId: "b" },
        ],
      }),
    ).toThrow(/Duplicate case id/);
  });

  it("rejects string/unknown nested executable controls without coercion", () => {
    expect(() =>
      normalizeSuiteConfig({
        name: "demo",
        traces: "./traces",
        cases: [{ id: "obs", expectedObservations: ["policyShown"] }],
        eval: { requireSuccess: "true" },
      }),
    ).toThrow(/eval\.requireSuccess must be a boolean/);

    expect(() =>
      normalizeSuiteConfig({
        name: "demo",
        traces: "./traces",
        cases: [{ id: "obs", expectedObservations: ["policyShown"] }],
        eval: { requireSucces: true },
      }),
    ).toThrow(/eval has unknown key "requireSucces"/);

    expect(() =>
      normalizeSuiteConfig({
        name: "demo",
        traces: "./traces",
        cases: [{ id: "a", runId: "x" }],
        checks: { select: ["run.status"], run: { maxDurationMs: Number.NaN } },
      }),
    ).toThrow(/maxDurationMs must be a non-negative finite number/);

    expect(() =>
      normalizeSuiteConfig({
        name: "demo",
        traces: "./traces",
        cases: [{ id: "a", runId: "x", captureOnly: true }],
      }),
    ).toThrow(/cases\[0\] has unknown key "captureOnly"/);
  });

  it("accepts typed requireSuccess boolean under strict validation", () => {
    const config = normalizeSuiteConfig({
      name: "demo",
      traces: "./traces",
      cases: [{ id: "basic", runId: "basic-run" }],
      eval: { requireSuccess: true },
    });
    expect(config.eval?.requireSuccess).toBe(true);
  });

  it("loads JSON config from disk", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-load-"));
    try {
      const configPath = path.join(dir, "agent-inspect.suite.json");
      await writeFile(
        configPath,
        JSON.stringify({
          name: "disk-suite",
          traces: ".",
          cases: [{ id: "case-1" }],
        }),
        "utf-8",
      );
      const loaded = await loadSuiteConfig({ configPath });
      expect(loaded.config.name).toBe("disk-suite");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("validates traces directory existence", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-validate-"));
    try {
      const tracesDir = path.join(dir, "traces");
      await mkdir(tracesDir, { recursive: true });
      const config = normalizeSuiteConfig({
        name: "valid",
        traces: "./traces",
        cases: [{ id: "case-1" }],
      });
      const result = await validateSuiteConfig(config, { configDir: dir });
      expect(result.ok).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("runs suite checks against outcome-mixed fixture", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const configPath = path.join(repoRoot, "fixtures/configs/outcome-suite.suite.json");
    const result = await runSuite({ configPath });
    expect(result.suiteName).toBe("outcome-suite");
    expect(result.cases).toHaveLength(1);
    expect(result.cases[0]?.status).toBe("pass");
    expect(result.ok).toBe(true);
    const markdown = renderSuiteReportMarkdown(result);
    expect(markdown).toContain("outcome-pass");
    expect(markdown).toContain("PASS");
  });
});

describe("suite assertion integrity", () => {
  const repoRoot = path.resolve(import.meta.dirname, "../../../..");
  const tracesDir = path.join(repoRoot, "fixtures/traces");

  async function writeSuiteConfig(
    dir: string,
    config: Record<string, unknown>,
  ): Promise<string> {
    const configPath = path.join(dir, "agent-inspect.suite.json");
    await writeFile(configPath, JSON.stringify(config, null, 2), "utf-8");
    return configPath;
  }

  it("fails closed when a case declares no effective assertions", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-no-assert-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "no-assertions",
        traces: tracesDir,
        cases: [{ id: "bare", runId: "minimal-success" }],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.status).toBe("error");
      expect(result.cases[0]?.status).toBe("error");
      expect(result.cases[0]?.diagnostics.some((d) => d.code === "AI_SUITE_NO_ASSERTIONS")).toBe(
        true,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("fails closed on unknown-only selectors", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-unknown-select-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "unknown-select",
        traces: tracesDir,
        checks: { select: ["run.sttaus"] },
        cases: [{ id: "typo", runId: "minimal-success" }],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.status).toBe("error");
      expect(result.cases[0]?.diagnostics.some((d) => d.code === "AI_SUITE_UNKNOWN_SELECTOR")).toBe(
        true,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("passes known run.status on a success trace", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-status-ok-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "status-ok",
        traces: tracesDir,
        checks: { select: ["run.status"] },
        cases: [{ id: "ok", runId: "minimal-success" }],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(true);
      expect(result.cases[0]?.status).toBe("pass");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects known + unknown selector combinations", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-mixed-select-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "mixed-select",
        traces: tracesDir,
        checks: { select: ["run.status", "run.sttaus"] },
        cases: [{ id: "mixed", runId: "minimal-success" }],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.status).toBe("error");
      expect(result.cases[0]?.diagnostics.some((d) => d.code === "AI_SUITE_UNKNOWN_SELECTOR")).toBe(
        true,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("honors eval.requireSuccess on an error trace", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-require-success-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "require-success",
        traces: tracesDir,
        eval: { requireSuccess: true },
        cases: [{ id: "error-run", runId: "minimal-error" }],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.cases[0]?.status).toBe("fail");
      expect(result.cases[0]?.checkOk).toBe(false);
      expect(result.cases[0]?.evalOk).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("fails run.status on the same error trace", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-status-error-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "status-error",
        traces: tracesDir,
        checks: { select: ["run.status"] },
        cases: [{ id: "error-run", runId: "minimal-error" }],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.cases[0]?.status).toBe("fail");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("preserves observation-only positive and negative controls", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-obs-only-"));
    try {
      const passPath = await writeSuiteConfig(dir, {
        name: "obs-pass",
        traces: tracesDir,
        cases: [
          {
            id: "present",
            runId: "outcome-pass",
            expectedObservations: ["policyShown"],
          },
        ],
      });
      const pass = await runSuite({ configPath: passPath });
      expect(pass.ok).toBe(true);
      expect(pass.cases[0]?.status).toBe("pass");

      const failPath = await writeSuiteConfig(dir, {
        name: "obs-fail",
        traces: tracesDir,
        cases: [
          {
            id: "missing",
            runId: "minimal-success",
            expectedObservations: ["policyShown"],
          },
        ],
      });
      const fail = await runSuite({ configPath: failPath });
      expect(fail.ok).toBe(false);
      expect(fail.cases[0]?.status).toBe("fail");
      expect(
        fail.cases[0]?.diagnostics.some((d) => d.code === "AI_SUITE_CASE_OBSERVATION_FAILED"),
      ).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("passes when expect matches a semantic check failure", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-expect-fail-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "expect-semantic-fail",
        traces: tracesDir,
        checks: { select: ["run.status"] },
        cases: [
          {
            id: "error-run",
            runId: "minimal-error",
            expect: {
              checkStatus: "fail",
              findingRuleIds: ["run.status"],
              minAssertions: 1,
            },
          },
        ],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(true);
      expect(result.cases[0]?.status).toBe("pass");
      expect(result.cases[0]?.checkOk).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects expect when the failing finding rule id does not match", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-expect-mismatch-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "expect-wrong-rule",
        traces: tracesDir,
        checks: { select: ["run.status"] },
        cases: [
          {
            id: "error-run",
            runId: "minimal-error",
            expect: {
              checkStatus: "fail",
              findingRuleIds: ["tool.usage"],
            },
          },
        ],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.cases[0]?.status).toBe("fail");
      expect(
        result.cases[0]?.diagnostics.some((d) => d.code === "AI_SUITE_EXPECT_MISMATCH"),
      ).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("fails a mixed suite containing an unasserted case", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-mixed-cases-"));
    try {
      const configPath = await writeSuiteConfig(dir, {
        name: "mixed-unasserted",
        traces: tracesDir,
        cases: [
          {
            id: "asserted",
            runId: "outcome-pass",
            expectedObservations: ["policyShown"],
          },
          { id: "bare", runId: "minimal-success" },
        ],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.cases.find((c) => c.id === "asserted")?.status).toBe("pass");
      expect(result.cases.find((c) => c.id === "bare")?.status).toBe("error");
      expect(
        result.cases
          .find((c) => c.id === "bare")
          ?.diagnostics.some((d) => d.code === "AI_SUITE_NO_ASSERTIONS"),
      ).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("suite run evidence binding (P1-1)", () => {
  function runStarted(runId: string, ts: number): string {
    return JSON.stringify({
      schemaVersion: "0.1",
      event: "run_started",
      timestamp: ts,
      runId,
      name: runId,
      startTime: ts,
    });
  }

  function runCompleted(runId: string, ts: number): string {
    return JSON.stringify({
      schemaVersion: "0.1",
      event: "run_completed",
      timestamp: ts,
      runId,
      status: "success",
      endTime: ts,
      durationMs: 20,
    });
  }

  function stepPair(runId: string, stepId: string, ts: number): string[] {
    return [
      JSON.stringify({
        schemaVersion: "0.1",
        event: "step_started",
        timestamp: ts,
        runId,
        stepId,
        name: "tool:lookup",
        type: "tool",
        startTime: ts,
        metadata: { toolName: "lookup" },
      }),
      JSON.stringify({
        schemaVersion: "0.1",
        event: "step_completed",
        timestamp: ts + 5,
        runId,
        stepId,
        status: "success",
        endTime: ts + 5,
        durationMs: 5,
      }),
    ];
  }

  function outcome(
    runId: string,
    name: string,
    status: "passed" | "failed",
    ts: number,
  ): string {
    return JSON.stringify({
      schemaVersion: "0.1",
      event: "outcome_observed",
      timestamp: ts,
      runId,
      outcomeId: `${runId}-${name}`,
      name,
      expectation: name,
      status,
      method: "custom",
      observedAt: ts,
    });
  }

  async function writeMultiRunTrace(
    dir: string,
    fileName: string,
    order: "ab" | "ba",
  ): Promise<string> {
    const runA = [
      runStarted("run-a", 1_700_000_001_000),
      ...stepPair("run-a", "a1", 1_700_000_001_010),
      runCompleted("run-a", 1_700_000_001_020),
    ];
    const runB = [
      runStarted("run-b", 1_700_000_002_000),
      ...stepPair("run-b", "b1", 1_700_000_002_010),
      outcome("run-b", "answerReady", "passed", 1_700_000_002_015),
      runCompleted("run-b", 1_700_000_002_020),
    ];
    const lines = order === "ab" ? [...runA, ...runB] : [...runB, ...runA];
    const filePath = path.join(dir, fileName);
    await writeFile(filePath, `${lines.join("\n")}\n`, "utf-8");
    return filePath;
  }

  async function writeSuiteConfig(
    dir: string,
    config: Record<string, unknown>,
  ): Promise<string> {
    const configPath = path.join(dir, "agent-inspect.suite.json");
    await writeFile(configPath, JSON.stringify(config, null, 2), "utf-8");
    return configPath;
  }

  it("preserves case.runId on explicit trace path resolution", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-resolve-runid-"));
    try {
      const tracePath = await writeMultiRunTrace(dir, "combined.jsonl", "ab");
      const resolved = await resolveSuiteCaseTrace(
        { id: "case-a", trace: path.basename(tracePath), runId: "run-a" },
        { configDir: dir, tracesDir: dir },
      );
      expect(resolved.missing).toBe(false);
      expect(resolved.runId).toBe("run-a");
      expect(resolved.tracePath).toBe(tracePath);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("fails observation for run A when only run B recorded it (both file orders)", async () => {
    for (const order of ["ab", "ba"] as const) {
      const dir = await mkdtemp(path.join(os.tmpdir(), `suite-bind-${order}-`));
      try {
        await writeMultiRunTrace(dir, "combined.jsonl", order);
        const configPath = await writeSuiteConfig(dir, {
          name: `bind-${order}`,
          traces: ".",
          cases: [
            {
              id: "case-a",
              trace: "combined.jsonl",
              runId: "run-a",
              expectedObservations: ["answerReady"],
            },
          ],
        });
        const result = await runSuite({ configPath });
        expect(result.ok).toBe(false);
        expect(result.cases[0]?.status).toBe("fail");
        expect(result.cases[0]?.runId).toBe("run-a");
        expect(
          result.cases[0]?.diagnostics.some(
            (d) => d.code === "AI_SUITE_CASE_OBSERVATION_FAILED",
          ),
        ).toBe(true);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  it("passes when the selected run B has the observation and required tool", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-bind-b-pass-"));
    try {
      await writeMultiRunTrace(dir, "combined.jsonl", "ab");
      const configPath = await writeSuiteConfig(dir, {
        name: "bind-b",
        traces: ".",
        cases: [
          {
            id: "case-b",
            trace: "combined.jsonl",
            runId: "run-b",
            requireTools: ["lookup"],
            expectedObservations: ["answerReady"],
          },
        ],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(true);
      expect(result.cases[0]?.status).toBe("pass");
      expect(result.cases[0]?.runId).toBe("run-b");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("errors when requested run is absent from an otherwise passing file", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-bind-missing-run-"));
    try {
      const onlyB = [
        runStarted("run-b", 1_700_000_002_000),
        outcome("run-b", "answerReady", "passed", 1_700_000_002_015),
        runCompleted("run-b", 1_700_000_002_020),
      ];
      await writeFile(path.join(dir, "run-a.jsonl"), `${onlyB.join("\n")}\n`, "utf-8");
      const configPath = await writeSuiteConfig(dir, {
        name: "missing-a",
        traces: ".",
        cases: [
          {
            id: "case-a",
            runId: "run-a",
            expectedObservations: ["answerReady"],
          },
        ],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.cases[0]?.status).toBe("error");
      expect(
        result.cases[0]?.diagnostics.some(
          (d) => d.code === "AI_SUITE_RUN_SELECTION_REQUIRED",
        ),
      ).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("accepts a sole run whose id differs from the case label", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-bind-sole-label-"));
    try {
      const sole = [
        runStarted("actual-run", 1_700_000_001_000),
        outcome("actual-run", "answerReady", "passed", 1_700_000_001_015),
        runCompleted("actual-run", 1_700_000_001_020),
      ];
      await writeFile(path.join(dir, "labeled.jsonl"), `${sole.join("\n")}\n`, "utf-8");
      const configPath = await writeSuiteConfig(dir, {
        name: "sole-label",
        traces: ".",
        cases: [
          {
            id: "case-label",
            trace: "labeled.jsonl",
            expectedObservations: ["answerReady"],
          },
        ],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(true);
      expect(result.cases[0]?.status).toBe("pass");
      expect(result.cases[0]?.runId).toBe("actual-run");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("errors on ambiguous multi-run file without a selector", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-bind-ambiguous-"));
    try {
      await writeMultiRunTrace(dir, "combined.jsonl", "ab");
      const configPath = await writeSuiteConfig(dir, {
        name: "ambiguous",
        traces: ".",
        cases: [
          {
            id: "case-ambiguous",
            trace: "combined.jsonl",
            expectedObservations: ["answerReady"],
          },
        ],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.cases[0]?.status).toBe("error");
      expect(
        result.cases[0]?.diagnostics.some(
          (d) => d.code === "AI_SUITE_RUN_SELECTION_REQUIRED",
        ),
      ).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does not credit a neighbor run for required tools", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "suite-bind-tool-"));
    try {
      const runA = [
        runStarted("run-a", 1_700_000_001_000),
        runCompleted("run-a", 1_700_000_001_020),
      ];
      const runB = [
        runStarted("run-b", 1_700_000_002_000),
        ...stepPair("run-b", "b1", 1_700_000_002_010),
        runCompleted("run-b", 1_700_000_002_020),
      ];
      await writeFile(
        path.join(dir, "combined.jsonl"),
        `${[...runA, ...runB].join("\n")}\n`,
        "utf-8",
      );
      const configPath = await writeSuiteConfig(dir, {
        name: "tool-bind",
        traces: ".",
        cases: [
          {
            id: "case-a",
            trace: "combined.jsonl",
            runId: "run-a",
            requireTools: ["lookup"],
          },
        ],
      });
      const result = await runSuite({ configPath });
      expect(result.ok).toBe(false);
      expect(result.cases[0]?.status).toBe("fail");
      expect(result.cases[0]?.runId).toBe("run-a");
      expect(result.cases[0]?.checkOk).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

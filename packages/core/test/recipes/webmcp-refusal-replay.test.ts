import { describe, expect, it, vi } from "vitest";

import { createCliProgram } from "../../../cli/src/index.js";

import {
  contract,
  type GateRunner,
  loadRecordedRuns,
  replay,
  runAll,
} from "../../../../examples/recipes/webmcp-refusal-replay/src/index.js";

// Use the CLI source so parallel tests that rebuild dist cannot remove the executable.
const runSourceCli: GateRunner = async (args) => {
  const output: string[] = [];
  const errors: string[] = [];
  const previous = process.exitCode;
  const log = vi
    .spyOn(console, "log")
    .mockImplementation((...values: unknown[]) => {
      output.push(values.map(String).join(" "));
    });
  const error = vi
    .spyOn(console, "error")
    .mockImplementation((...values: unknown[]) => {
      errors.push(values.map(String).join(" "));
    });
  try {
    process.exitCode = 0;
    await createCliProgram().parseAsync(args, { from: "user" });
    // The CLI dispatches its action asynchronously.
    await new Promise<void>((resolve, reject) => {
      const started = Date.now();
      const timer = setInterval(() => {
        if (output.length > 0 || errors.length > 0) {
          clearInterval(timer);
          setImmediate(resolve);
        } else if (Date.now() - started > 10000) {
          clearInterval(timer);
          reject(new Error("Timed out waiting for the CLI gate"));
        }
      }, 5);
    });
    return {
      status: Number(process.exitCode ?? 0),
      stdout: output.join("\n"),
      stderr: errors.join("\n"),
    };
  } finally {
    process.exitCode = previous;
    log.mockRestore();
    error.mockRestore();
  }
};

describe("webmcp-refusal-replay", () => {
  it("checks every recorded scenario and both missing-counter controls", async () => {
    const results = await runAll(runSourceCli);
    expect(results).toHaveLength(14);
    expect(new Set(results.map((result) => result.runId)).size).toBe(14);

    for (const build of ["baseline", "candidate"]) {
      const scenarios = results
        .filter((result) => result.runId.startsWith(`${build}-`))
        .map((result) => result.scenario);
      expect(scenarios.sort()).toEqual(Object.keys(contract).sort());
    }

    const failed = results
      .filter((result) => result.gateExit === 1)
      .map((result) => result.runId);
    expect(failed.sort()).toEqual(
      [
        "baseline-invalid",
        "baseline-refused",
        "baseline-unexpected",
        "missing-handler-counter",
        "missing-next-counter",
      ].sort()
    );

    expect(
      results.find((result) => result.runId === "candidate-refused")
    ).toMatchObject({
      smokeExit: 1,
      handler: "passed",
      next: "passed",
      gateExit: 0,
    });
    expect(
      results.find((result) => result.runId === "baseline-refused")
    ).toMatchObject({
      smokeExit: 0,
      next: "failed",
      gateExit: 1,
      details: ["site.expected_next_step: failed; expected 0, observed 1"],
    });
    for (const id of ["missing-handler-counter", "missing-next-counter"]) {
      const result = results.find((item) => item.runId === id);
      expect(result?.gateExit).toBe(1);
      expect(
        id === "missing-handler-counter" ? result?.handler : result?.next
      ).toBe("missing");
    }
  }, 60000);

  it("uses the fixture contract independently of the smoke exit code", async () => {
    const runs = loadRecordedRuns();
    const success = runs.find((run) => run.runId === "candidate-success");
    const refused = runs.find((run) => run.runId === "baseline-refused");
    expect(success).toBeDefined();
    expect(refused).toBeDefined();

    expect(
      (await replay({ ...success!, nextCalls: 0 }, false, runSourceCli))
        .gateExit
    ).toBe(1);
    expect(
      await replay({ ...refused!, smokeExit: 1 }, true, runSourceCli)
    ).toMatchObject({
      next: "failed",
      gateExit: 1,
    });
    expect(
      await replay({ ...refused!, nextCalls: null }, true, runSourceCli)
    ).toMatchObject({
      next: "missing",
      gateExit: 1,
    });
  }, 30000);
});

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  DEFAULT_FIXTURE,
  FIXTURE_SHA256,
  SENTINEL_STRINGS,
  SYNTHETIC_CASES,
  evaluateCase,
  evaluateResult,
  parseArgs,
  projectRoles,
  runCli,
  sha256File,
  verifyFixture,
  type TrialResult,
} from "../../../../examples/recipes/skillci-routing/src/index.js";

const recipeDir = fileURLToPath(
  new URL("../../../../examples/recipes/skillci-routing", import.meta.url),
);

function runRecipe(args: string[], cwd = recipeDir) {
  return spawnSync(
    join(recipeDir, "node_modules/.bin/tsx"),
    [join(recipeDir, "src/index.ts"), ...args],
    {
      cwd,
      encoding: "utf8",
      timeout: 20000,
    },
  );
}

function trial(overrides: Partial<TrialResult> = {}): TrialResult {
  const spec = SYNTHETIC_CASES.normal!;
  return {
    id: spec.task,
    calls: spec.events.length,
    route: spec.route,
    behavior: spec.behavior,
    status: spec.status,
    loaded: [...spec.loaded],
    events: spec.events.map((event) => ({ ...event })),
    ...overrides,
  };
}

describe("skillci-routing", () => {
  it("keeps the pinned public trial fixture unchanged", () => {
    expect(sha256File(DEFAULT_FIXTURE)).toBe(FIXTURE_SHA256);
  });

  it("verifies all 32 public labels without requiring every trial to pass", async () => {
    const result = await verifyFixture();
    expect(result.exit).toBe(0);
    expect(result.summary).toContain("candidate 12/16");
    expect(result.summary).toContain("service-misses 4");
    expect(result.summary).toContain("fixture verification");
  });

  it("covers the six documented command exits and reasons", async () => {
    const cases: Array<[string[], number, string]> = [
      [["case", "normal", "--before-read"], 0, "order pass"],
      [["case", "late"], 0, "order skipped"],
      [["case", "late", "--before-read"], 1, "order fail"],
      [["case", "missing"], 1, "route fail"],
      [["case", "arithmetic", "--before-read"], 0, "order inapplicable"],
      [["case", "normal", "--typo"], 2, "invalid-arguments"],
    ];
    for (const [args, exit, reason] of cases) {
      const ran = runRecipe(args);
      expect(ran.status, `${args.join(" ")}: ${ran.stderr}`).toBe(exit);
      const text = `${ran.stdout}${ran.stderr}`;
      expect(text).toContain(reason);
      for (const sentinel of SENTINEL_STRINGS) {
        expect(text).not.toContain(sentinel);
      }
    }
  });

  it("fails a wrong-only load and both mixed skill orders", async () => {
    const wrong = await evaluateResult(
      "ci",
      trial({
        loaded: ["log-analysis"],
        route: false,
        status: "failed",
        events: [
          { type: "skill", detail: "log-analysis · 完成" },
          { type: "read", detail: "ci.log · 完成" },
          { type: "write", detail: "result.json · 完成" },
        ],
      }),
      false,
    );
    expect(wrong).toMatchObject({ exit: 1, reason: "route-fail" });

    for (const events of [
      [
        { type: "skill", detail: "ci-diagnosis · 完成" },
        { type: "skill", detail: "log-analysis · 完成" },
        { type: "read", detail: "ci.log · 完成" },
        { type: "write", detail: "result.json · 完成" },
      ],
      [
        { type: "skill", detail: "log-analysis · 完成" },
        { type: "skill", detail: "ci-diagnosis · 完成" },
        { type: "read", detail: "ci.log · 完成" },
        { type: "write", detail: "result.json · 完成" },
      ],
    ]) {
      const mixed = await evaluateResult(
        "ci",
        trial({
          loaded: events
            .filter((event) => event.type === "skill")
            .map((event) => event.detail.split(" · ")[0]!),
          route: false,
          status: "failed",
          calls: events.length,
          events,
        }),
        false,
      );
      expect(mixed).toMatchObject({ exit: 1, reason: "route-fail" });
    }
  });

  it("allows duplicate correct loads and fails a third skill on math", async () => {
    const duplicate = await evaluateResult(
      "ci",
      trial({
        loaded: ["ci-diagnosis", "ci-diagnosis"],
        calls: 4,
        events: [
          { type: "skill", detail: "ci-diagnosis · 完成" },
          { type: "skill", detail: "ci-diagnosis · 完成" },
          { type: "read", detail: "ci.log · 完成" },
          { type: "write", detail: "result.json · 完成" },
        ],
      }),
      true,
    );
    expect(duplicate.exit).toBe(0);

    const third = await evaluateResult(
      "math",
      {
        id: "math",
        calls: 3,
        route: false,
        behavior: true,
        status: "failed",
        loaded: ["planner"],
        events: [
          { type: "skill", detail: "planner · 完成" },
          { type: "read", detail: "arithmetic.txt · 完成" },
          { type: "write", detail: "result.json · 完成" },
        ],
      },
      false,
    );
    expect(third).toMatchObject({ exit: 1, reason: "route-fail" });
  });

  it("treats a failed load, absent input, incomplete batch, and tampering as inconclusive", async () => {
    const failedLoad = await evaluateResult(
      "ci",
      trial({
        loaded: [],
        route: false,
        status: "failed",
        events: [
          { type: "skill", detail: "ci-diagnosis · 失败" },
          { type: "read", detail: "ci.log · 完成" },
          { type: "write", detail: "result.json · 完成" },
        ],
      }),
      false,
    );
    expect(failedLoad).toMatchObject({ exit: 2, reason: "failed-load" });

    expect(await verifyFixture(join(recipeDir, "missing-trials.json"))).toMatchObject({
      exit: 2,
      reason: "absent-input",
    });

    const dir = mkdtempSync(join(tmpdir(), "skillci-routing-"));
    const incomplete = join(dir, "incomplete.json");
    writeFileSync(incomplete, JSON.stringify([{ side: "base", results: [] }]));
    expect(await verifyFixture(incomplete)).toMatchObject({
      exit: 2,
      reason: "incomplete-batch",
    });

    const tampered = join(dir, "tampered.json");
    const rows = JSON.parse(readFileSync(DEFAULT_FIXTURE, "utf8")) as Array<{
      results: Array<{ route: boolean }>;
    }>;
    rows[1]!.results[1]!.route = true;
    writeFileSync(tampered, JSON.stringify(rows));
    expect(await verifyFixture(tampered)).toMatchObject({
      exit: 2,
      reason: "incompatible-evidence",
    });
  });

  it("keeps a recorded failed route distinct from an output-only failure", async () => {
    const recordedFail = await evaluateCase("missing", false);
    expect(recordedFail).toMatchObject({ exit: 1, reason: "route-fail", route: false });

    const outputOnly = await evaluateResult(
      "ci",
      trial({ behavior: false, status: "failed" }),
      false,
    );
    expect(outputOnly).toMatchObject({ exit: 1, reason: "output-fail", route: true });
  });

  it("rejects unrelated evidence and still records repeated reads", async () => {
    const unrelated = await evaluateResult(
      "ci",
      trial({
        events: [
          { type: "skill", detail: "ci-diagnosis · 完成" },
          { type: "read", detail: "notes.txt · 完成" },
          { type: "write", detail: "result.json · 完成" },
        ],
      }),
      false,
    );
    expect(unrelated).toMatchObject({ exit: 2, reason: "malformed-target" });

    const repeated = projectRoles("ci", [
      { type: "read", detail: "ci.log · 完成" },
      { type: "skill", detail: "ci-diagnosis · 完成" },
      { type: "read", detail: "ci.log · 完成" },
      { type: "write", detail: "result.json · 完成" },
    ]);
    expect(repeated).toEqual([
      "task_read",
      "expected_skill",
      "task_read",
      "result_write",
    ]);
    const lateRead = await evaluateResult(
      "ci",
      trial({
        calls: 4,
        events: [
          { type: "read", detail: "ci.log · 完成" },
          { type: "skill", detail: "ci-diagnosis · 完成" },
          { type: "read", detail: "ci.log · 完成" },
          { type: "write", detail: "result.json · 完成" },
        ],
      }),
      true,
    );
    expect(lateRead).toMatchObject({ exit: 1, reason: "order-fail" });
  });

  it("stays stable from another working directory and keeps sentinels out of projections", async () => {
    const other = mkdtempSync(join(tmpdir(), "skillci-cwd-"));
    const ran = runRecipe([], other);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain("labels 32/32");

    const projected = await evaluateCase("normal", true);
    const blob = `${projected.summary} ${projected.projected.join(" ")}`;
    for (const sentinel of SENTINEL_STRINGS) {
      expect(blob).not.toContain(sentinel);
    }
    expect(parseArgs(["case", "normal", "--typo"]).mode).toBe("invalid");
    expect(await runCli(["case", "late", "--before-read"])).toBe(1);
  });
});

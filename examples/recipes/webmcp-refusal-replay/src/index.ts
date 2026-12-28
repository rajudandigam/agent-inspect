import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { createInspector } from "agent-inspect";
import { bufferedFileWriter } from "agent-inspect/writers";

export const HANDLER = "site.search_handler_count";
export const NEXT = "site.expected_next_step";

// The fixture contract is independent of the smoke CLI result and the recorded counters.
export const contract = {
  success: { handler: 1, next: 1 },
  refused: { handler: 1, next: 0 },
  unexpected: { handler: 1, next: 0 },
  invalid: { handler: 0, next: 0 },
  message: { handler: 1, next: 0 },
  mixed: { handler: 1, next: 1 },
} as const;

type Scenario = keyof typeof contract;

export interface RecordedRun {
  runId: string;
  build: string;
  scenario: Scenario;
  handlerCalls?: unknown;
  nextCalls?: unknown;
  smokeExit: number;
}

interface GateCheck {
  name: string;
  actual: unknown;
  message?: string;
  [key: string]: unknown;
}

interface GateResult {
  ok: boolean;
  runCount: number;
  checks: GateCheck[];
}

export interface ReplayResult {
  runId: string;
  scenario: Scenario;
  smokeExit: number;
  handler: unknown;
  next: unknown;
  gateExit: number;
  details: string[];
}

const cli = fileURLToPath(
  new URL("../../../../packages/cli/dist/index.cjs", import.meta.url)
);

export function loadRecordedRuns(): RecordedRun[] {
  const data = JSON.parse(
    readFileSync(new URL("../recorded-counts.json", import.meta.url), "utf8")
  ) as { runs: RecordedRun[] };
  return data.runs;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function findCheck(gate: GateResult, name: string): GateCheck {
  const matches = gate.checks.filter(
    (check) =>
      check.name === name ||
      check.name.endsWith(` ${name}`) ||
      check.name.endsWith(`:${name}`)
  );
  assert.equal(
    matches.length,
    1,
    `Expected one gate check for ${name}: ${JSON.stringify(gate.checks)}`
  );
  return matches[0]!;
}

export type GateRunner = (
  args: string[]
) =>
  | { status: number | null; stdout: string; stderr: string; error?: Error }
  | Promise<{
      status: number | null;
      stdout: string;
      stderr: string;
      error?: Error;
    }>;

const runBuiltCli: GateRunner = (args) =>
  spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    timeout: 12000,
  });

export async function replay(
  run: RecordedRun,
  unrelated = false,
  runCli: GateRunner = runBuiltCli
): Promise<ReplayResult> {
  assert(
    Object.hasOwn(contract, run.scenario),
    `Unknown scenario: ${run.scenario}`
  );
  const expected = contract[run.scenario];
  const root = mkdtempSync(join(tmpdir(), "webmcp-refusal-replay-"));
  try {
    const dir = join(root, "trace");
    mkdirSync(dir);
    const inspector = createInspector({
      enabled: true,
      silent: true,
      traceDir: dir,
      writer: bufferedFileWriter({ dir, flushIntervalMs: 30 }),
      capture: { onSuccess: "none", onError: "none" },
    });
    try {
      await inspector.run(
        "Recorded WebMCP call counts",
        async () => {
          const observations = [
            {
              name: HANDLER,
              expectation:
                "The search implementation runs as often as the scenario allows.",
              expected: expected.handler,
              actual: run.handlerCalls,
            },
            {
              name: NEXT,
              expectation:
                "The continuation count matches the scenario contract.",
              expected: expected.next,
              actual: run.nextCalls,
            },
          ];
          for (const observation of observations) {
            if (!isCount(observation.actual)) continue;
            await inspector.observeOutcome(observation.name, {
              expectation: observation.expectation,
              method: "custom",
              status:
                observation.actual === observation.expected
                  ? "passed"
                  : "failed",
              evidence: {
                source: "loopback-counter",
                derived: true,
                recordedRun: run.runId,
                build: run.build,
                scenario: run.scenario,
                expected: observation.expected,
                actual: observation.actual,
              },
            });
          }
          if (unrelated) {
            await inspector.observeOutcome("site.unrelated", {
              expectation: "An unrelated observation passed.",
              method: "custom",
              status: "passed",
            });
          }
        },
        { runId: run.runId }
      );
      await inspector.flush();
    } finally {
      await inspector.close();
    }

    const events = readdirSync(dir)
      .filter((name) => name.endsWith(".jsonl"))
      .flatMap((name) =>
        readFileSync(join(dir, name), "utf8")
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as { runId: string; kind: string })
      );
    assert(events.length > 0, `${run.runId}: no trace was written`);
    assert(
      events.every((event) => event.runId === run.runId),
      `${run.runId}: trace contains another run`
    );
    assert(
      events.every((event) => event.kind !== "TOOL"),
      `${run.runId}: derived replay must not create tool spans`
    );

    const gate = async (names: string[]) => {
      const result = await runCli([
        "gate",
        "--dir",
        dir,
        ...names.flatMap((name) => ["--require-observation", name]),
        "--json",
      ]);
      assert(
        result.status === 0 || result.status === 1,
        `${run.runId}: gate failed to run: ${result.error ?? ""} ${
          result.stderr
        }`
      );
      assert(
        result.stdout.trim().length > 0,
        `${run.runId}: gate exited ${result.status} without output: ${result.stderr}`
      );
      const parsed = JSON.parse(result.stdout) as GateResult;
      assert.equal(parsed.runCount, 1);
      assert.equal(parsed.checks.length, 2);
      assert.equal(parsed.ok, result.status === 0);
      return { exit: result.status, parsed };
    };

    const forward = await gate([HANDLER, NEXT]);
    const reverse = await gate([NEXT, HANDLER]);
    assert.equal(
      reverse.exit,
      forward.exit,
      `${run.runId}: flag order changed the gate result`
    );
    const handler = findCheck(forward.parsed, HANDLER);
    const next = findCheck(forward.parsed, NEXT);
    assert.equal(findCheck(reverse.parsed, HANDLER).actual, handler.actual);
    assert.equal(findCheck(reverse.parsed, NEXT).actual, next.actual);

    const details: string[] = [];
    for (const [name, check, wanted, actual] of [
      [HANDLER, handler, expected.handler, run.handlerCalls],
      [NEXT, next, expected.next, run.nextCalls],
    ] as const) {
      if (check.actual === "passed") continue;
      if (!isCount(actual)) {
        details.push(
          `${name}: ${String(check.actual)}; required counter was not recorded`
        );
      } else {
        details.push(
          `${name}: ${String(
            check.actual
          )}; expected ${wanted}, observed ${actual}`
        );
      }
    }

    return {
      runId: run.runId,
      scenario: run.scenario,
      smokeExit: run.smokeExit,
      handler: handler.actual,
      next: next.actual,
      gateExit: forward.exit,
      details,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export async function runAll(
  runCli: GateRunner = runBuiltCli
): Promise<ReplayResult[]> {
  const recorded = loadRecordedRuns();
  const refused = recorded.find((run) => run.runId === "candidate-refused");
  assert(refused, "Missing candidate-refused recording");
  const { nextCalls: _next, ...withoutNext } = refused;
  const { handlerCalls: _handler, ...withoutHandler } = refused;

  const cases: Array<{ run: RecordedRun; unrelated?: boolean }> = [
    ...recorded.map((run) => ({ run })),
    { run: { ...withoutNext, runId: "missing-next-counter" }, unrelated: true },
    {
      run: { ...withoutHandler, runId: "missing-handler-counter" },
      unrelated: true,
    },
  ];
  assert.equal(new Set(cases.map(({ run }) => run.runId)).size, cases.length);

  const results: ReplayResult[] = [];
  for (const { run, unrelated } of cases) {
    const result = await replay(run, unrelated, runCli);
    const expected = contract[run.scenario];
    const status = (actual: unknown, wanted: number) =>
      !isCount(actual) ? "missing" : actual === wanted ? "passed" : "failed";
    const handler = status(run.handlerCalls, expected.handler);
    const next = status(run.nextCalls, expected.next);
    assert.equal(
      result.handler,
      handler,
      `${run.runId}: unexpected handler verdict`
    );
    assert.equal(
      result.next,
      next,
      `${run.runId}: unexpected continuation verdict`
    );
    assert.equal(
      result.gateExit,
      handler === "passed" && next === "passed" ? 0 : 1,
      `${run.runId}: unexpected gate exit`
    );
    results.push(result);
  }
  return results;
}

async function main() {
  const selected = process.argv[2];
  const recorded = loadRecordedRuns();
  let results: ReplayResult[];
  if (selected === undefined) {
    results = await runAll();
  } else if (selected === "missing-next-counter") {
    const refused = recorded.find((run) => run.runId === "candidate-refused");
    assert(refused);
    const { nextCalls: _next, ...rest } = refused;
    results = [await replay({ ...rest, runId: selected }, true)];
  } else {
    const run = recorded.find((item) => item.runId === selected);
    assert(run, `Unknown run: ${selected}`);
    results = [await replay(run)];
  }
  for (const result of results) {
    console.log(
      `${result.runId}: smoke exit ${result.smokeExit}; handler ${String(
        result.handler
      )}; next ${String(result.next)}; gate exit ${result.gateExit}`
    );
    for (const detail of result.details) console.log(`  ${detail}`);
  }
  if (selected === undefined) {
    console.log(`Verified ${results.length} replays; both flag orders agree.`);
  } else {
    process.exitCode = results[0]!.gateExit;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

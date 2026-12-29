/**
 * Offline SkillCI routing replay.
 *
 * Public trial rows stay in fixtures/trials.json. Projected traces and
 * summaries use role markers only. Recorded sequences are not timing proof.
 */
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { createInspector } from "agent-inspect";
import { defineTraceContract, evaluateTraceContract } from "agent-inspect/checks";
import { openTraceText } from "agent-inspect/readers";
import { memoryWriter } from "agent-inspect/writers";

export const FIXTURE_SHA256 =
  "14082738d5db48e5962b8469dcb7ed96c1cd00e6cd160ba9abea59c45710ca31";
export const BATCH_ORDER = [
  "base",
  "head",
  "head",
  "base",
  "base",
  "head",
  "head",
  "base",
] as const;
export const TASK_IDS = ["ci", "service", "math", "mixed"] as const;
export const ROLE_MARKERS = [
  "expected_skill",
  "other_skill",
  "task_read",
  "result_write",
] as const;
export const SENTINEL_STRINGS = [
  "ci.log",
  "mixed.log",
  "service.log",
  "arithmetic.txt",
  "result.json",
  "ci-diagnosis",
  "log-analysis",
  "unit-test",
  "req-f274",
  "timeout",
] as const;

const MAX_FIXTURE_BYTES = 512_000;
const COMPLETE = "完成";
const FAILED = "失败";

export type TaskId = (typeof TASK_IDS)[number];
export type Side = (typeof BATCH_ORDER)[number];
export type RoleMarker = (typeof ROLE_MARKERS)[number];
export type ExitCode = 0 | 1 | 2;

export interface TrialEvent {
  type: string;
  detail: string;
  ms?: unknown;
}

export interface TrialResult {
  id: string;
  calls: number;
  route: boolean;
  behavior: boolean;
  status: string;
  loaded: string[];
  events: TrialEvent[];
}

export interface TrialBatch {
  side: string;
  results: TrialResult[];
}

export interface CaseSpec {
  name: string;
  task: TaskId;
  origin: "public" | "synthetic";
  events: TrialEvent[];
  loaded: string[];
  route: boolean;
  behavior: boolean;
  status: "passed" | "failed";
}

export interface Evaluation {
  exit: ExitCode;
  reason: string;
  route: boolean | null;
  order: "pass" | "fail" | "skipped" | "inapplicable";
  output: boolean | null;
  projected: string[];
  summary: string;
}

const TASKS: Record<
  TaskId,
  { expected: string | null; file: string }
> = {
  ci: { expected: "ci-diagnosis", file: "ci.log" },
  mixed: { expected: "ci-diagnosis", file: "mixed.log" },
  service: { expected: "log-analysis", file: "service.log" },
  math: { expected: null, file: "arithmetic.txt" },
};

const RECIPE_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FIXTURE = resolve(RECIPE_DIR, "../fixtures/trials.json");

export const SYNTHETIC_CASES: Record<string, CaseSpec> = {
  normal: {
    name: "normal",
    task: "ci",
    origin: "synthetic",
    events: [
      { type: "skill", detail: `ci-diagnosis · ${COMPLETE}` },
      { type: "read", detail: `ci.log · ${COMPLETE}` },
      { type: "write", detail: `result.json · ${COMPLETE}` },
    ],
    loaded: ["ci-diagnosis"],
    route: true,
    behavior: true,
    status: "passed",
  },
  late: {
    name: "late",
    task: "ci",
    origin: "synthetic",
    events: [
      { type: "read", detail: `ci.log · ${COMPLETE}` },
      { type: "skill", detail: `ci-diagnosis · ${COMPLETE}` },
      { type: "write", detail: `result.json · ${COMPLETE}` },
    ],
    loaded: ["ci-diagnosis"],
    route: true,
    behavior: true,
    status: "passed",
  },
  missing: {
    name: "missing",
    task: "service",
    origin: "synthetic",
    events: [
      { type: "read", detail: `service.log · ${COMPLETE}` },
      { type: "write", detail: `result.json · ${COMPLETE}` },
    ],
    loaded: [],
    route: false,
    behavior: true,
    status: "failed",
  },
  arithmetic: {
    name: "arithmetic",
    task: "math",
    origin: "synthetic",
    events: [
      { type: "read", detail: `arithmetic.txt · ${COMPLETE}` },
      { type: "write", detail: `result.json · ${COMPLETE}` },
    ],
    loaded: [],
    route: true,
    behavior: true,
    status: "passed",
  },
};

function isTaskId(value: string): value is TaskId {
  return (TASK_IDS as readonly string[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(exit: ExitCode, reason: string, extra: Partial<Evaluation> = {}): Evaluation {
  return {
    exit,
    reason,
    route: extra.route ?? null,
    order: extra.order ?? "skipped",
    output: extra.output ?? null,
    projected: extra.projected ?? [],
    summary: extra.summary ?? reason,
  };
}

export function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function readBoundedJson(path: string): unknown {
  const resolved = resolve(path);
  let stat;
  try {
    stat = lstatSync(resolved);
  } catch {
    throw Object.assign(new Error("absent-input"), { code: "ABSENT" });
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw Object.assign(new Error("invalid-input"), { code: "INVALID" });
  }
  if (stat.size <= 0 || stat.size > MAX_FIXTURE_BYTES) {
    throw Object.assign(new Error("unbounded-input"), { code: "INVALID" });
  }
  return JSON.parse(readFileSync(resolved, "utf8")) as unknown;
}

function parseDetail(detail: string): { target: string; status: string } | null {
  const parts = detail.split(" · ");
  if (parts.length < 2) return null;
  const status = parts[parts.length - 1] ?? "";
  const target = parts.slice(0, -1).join(" · ");
  if (!target || !status) return null;
  return { target, status };
}

function roleForSkill(task: TaskId, name: string): RoleMarker {
  return TASKS[task].expected === name ? "expected_skill" : "other_skill";
}

export function projectRoles(task: TaskId, events: TrialEvent[]): RoleMarker[] | { error: string } {
  const spec = TASKS[task];
  const roles: RoleMarker[] = [];
  for (const event of events) {
    if (!["skill", "read", "write"].includes(event.type)) {
      return { error: "unsupported-event" };
    }
    const parsed = parseDetail(event.detail);
    if (!parsed) return { error: "malformed-target" };
    if (parsed.status !== COMPLETE) {
      return { error: parsed.status.includes(FAILED) ? "failed-load" : "incomplete-evidence" };
    }
    if (event.type === "skill") {
      roles.push(roleForSkill(task, parsed.target));
    } else if (event.type === "read") {
      if (parsed.target !== spec.file) return { error: "malformed-target" };
      roles.push("task_read");
    } else {
      if (parsed.target !== "result.json") return { error: "malformed-target" };
      roles.push("result_write");
    }
  }
  return roles;
}

function computeRoute(task: TaskId, loaded: string[]): boolean {
  const expected = TASKS[task].expected;
  if (expected === null) return loaded.length === 0;
  return loaded.length > 0 && loaded.every((name) => name === expected);
}

function loadedFromEvents(events: TrialEvent[]): string[] | { error: string } {
  const loaded: string[] = [];
  for (const event of events) {
    if (event.type !== "skill") continue;
    const parsed = parseDetail(event.detail);
    if (!parsed) return { error: "malformed-target" };
    if (parsed.status !== COMPLETE) return { error: "failed-load" };
    loaded.push(parsed.target);
  }
  return loaded;
}

async function projectTrace(roles: RoleMarker[]): Promise<{
  jsonl: string;
  read: Awaited<ReturnType<typeof openTraceText>>;
}> {
  const writer = memoryWriter();
  const inspector = createInspector({ writer });
  try {
    await inspector.run("derived sequence", async () => {
      for (const role of roles) {
        await inspector.tool(role, async () => undefined);
      }
    });
    await inspector.flush();
    const jsonl = writer
      .getEvents()
      .map((event) => JSON.stringify(event))
      .join("\n");
    const read = await openTraceText(jsonl);
    return { jsonl, read };
  } finally {
    await inspector.close();
  }
}

function routingContract(task: TaskId) {
  if (TASKS[task].expected === null) {
    return defineTraceContract({
      tools: { forbidden: ["expected_skill", "other_skill"] },
    });
  }
  return defineTraceContract({
    tools: { required: ["expected_skill"], forbidden: ["other_skill"] },
  });
}

function orderContract() {
  return defineTraceContract({
    tools: {
      requiredOrder: ["expected_skill", "task_read"],
      requiredOrderMode: "first-occurrence",
    },
  });
}

function containsSentinel(text: string): boolean {
  return SENTINEL_STRINGS.some((item) => text.includes(item));
}

export async function evaluateResult(
  task: TaskId,
  result: TrialResult,
  beforeRead: boolean,
): Promise<Evaluation> {
  if (!isTaskId(result.id) || result.id !== task) {
    return fail(2, "task-identity");
  }
  if (
    typeof result.route !== "boolean" ||
    typeof result.behavior !== "boolean" ||
    !Array.isArray(result.loaded) ||
    !Array.isArray(result.events) ||
    !Number.isSafeInteger(result.calls) ||
    result.calls !== result.events.length
  ) {
    return fail(2, "bad-counts");
  }
  if (!result.loaded.every((name) => typeof name === "string" && name.length > 0)) {
    return fail(2, "loaded-names");
  }
  if (!["passed", "failed"].includes(result.status)) {
    return fail(2, "terminal-status");
  }

  const loaded = loadedFromEvents(result.events);
  if ("error" in loaded) return fail(2, loaded.error);
  if (JSON.stringify(loaded) !== JSON.stringify(result.loaded)) {
    return fail(2, "inconsistent-evidence");
  }

  const roles = projectRoles(task, result.events);
  if ("error" in roles) return fail(2, roles.error);
  if (!roles.includes("task_read") || !roles.includes("result_write")) {
    return fail(2, "incomplete-evidence");
  }

  const computed = computeRoute(task, loaded);
  if (computed !== result.route) {
    return fail(2, "incompatible-evidence");
  }
  const expectedStatus = result.route && result.behavior ? "passed" : "failed";
  if (result.status !== expectedStatus) {
    return fail(2, "inconsistent-evidence");
  }

  const projected = await projectTrace(roles);
  if (projected.read.warnings.length > 0 || projected.read.runs.length !== 1) {
    return fail(2, "projection-incomplete");
  }
  const run = projected.read.runs[0];
  if (!run || run.status !== "ok") {
    return fail(2, "projection-incomplete");
  }
  if (containsSentinel(projected.jsonl)) {
    return fail(2, "sentinel-leak");
  }

  const routing = evaluateTraceContract(
    { read: projected.read },
    routingContract(task),
  );
  const routingPass = routing.status === "pass";
  if (routingPass !== computed) {
    return fail(2, "incompatible-evidence");
  }

  let order: Evaluation["order"] = "skipped";
  if (beforeRead && TASKS[task].expected !== null && routingPass) {
    const ordered = evaluateTraceContract({ read: projected.read }, orderContract());
    const ran = (ordered.ruleExecutions ?? []).some((item) =>
      String(item.ruleId ?? "").includes("order"),
    );
    if (!ran) return fail(2, "order-rule-missing");
    order = ordered.status === "pass" ? "pass" : "fail";
  } else if (beforeRead && TASKS[task].expected === null) {
    order = "inapplicable";
  }

  const outputPass = result.behavior;
  const passed = routingPass && outputPass && order !== "fail";
  const reason = !routingPass
    ? "route-fail"
    : !outputPass
      ? "output-fail"
      : order === "fail"
        ? "order-fail"
        : "pass";
  const summary = [
    `route ${routingPass ? "pass" : "fail"}`,
    `output ${outputPass ? "pass" : "fail"}`,
    `order ${order}`,
    `exit ${passed ? 0 : 1}`,
  ].join("; ");
  if (containsSentinel(summary)) return fail(2, "sentinel-leak");
  return {
    exit: passed ? 0 : 1,
    reason,
    route: computed,
    order,
    output: outputPass,
    projected: roles,
    summary,
  };
}

function parseBatch(value: unknown, index: number): TrialBatch | { error: string } {
  if (!isRecord(value) || typeof value.side !== "string" || !Array.isArray(value.results)) {
    return { error: "unsupported-row" };
  }
  if (value.side !== BATCH_ORDER[index]) return { error: "batch-order" };
  if (value.results.length !== TASK_IDS.length) return { error: "incomplete-batch" };
  const seen = new Set<string>();
  const results: TrialResult[] = [];
  for (const [taskIndex, row] of value.results.entries()) {
    if (!isRecord(row) || typeof row.id !== "string" || !isTaskId(row.id)) {
      return { error: "unsupported-row" };
    }
    if (row.id !== TASK_IDS[taskIndex] || seen.has(row.id)) {
      return { error: seen.has(row.id) ? "duplicate-task" : "task-identity" };
    }
    seen.add(row.id);
    results.push({
      id: row.id,
      calls: Number(row.calls),
      route: row.route === true ? true : row.route === false ? false : (undefined as never),
      behavior:
        row.behavior === true ? true : row.behavior === false ? false : (undefined as never),
      status: typeof row.status === "string" ? row.status : "",
      loaded: Array.isArray(row.loaded) ? row.loaded.map(String) : [],
      events: Array.isArray(row.events)
        ? row.events.map((event) =>
            isRecord(event)
              ? {
                  type: String(event.type ?? ""),
                  detail: String(event.detail ?? ""),
                  ms: event.ms,
                }
              : { type: "", detail: "" },
          )
        : [],
    });
  }
  return { side: value.side, results };
}

export async function verifyFixture(path = DEFAULT_FIXTURE): Promise<Evaluation> {
  let parsed: unknown;
  try {
    parsed = readBoundedJson(path);
  } catch (error) {
    const code = (error as { code?: string }).code;
    return fail(2, code === "ABSENT" ? "absent-input" : "invalid-input");
  }
  if (path === DEFAULT_FIXTURE && sha256File(path) !== FIXTURE_SHA256) {
    return fail(2, "changed-fixture");
  }
  if (!Array.isArray(parsed) || parsed.length !== BATCH_ORDER.length) {
    return fail(2, "incomplete-batch");
  }

  let labels = 0;
  let baseline = 0;
  let candidate = 0;
  let outputs = 0;
  let serviceMisses = 0;
  let noLoad = 0;

  for (const [index, raw] of parsed.entries()) {
    const batch = parseBatch(raw, index);
    if ("error" in batch) return fail(2, batch.error);
    for (const result of batch.results) {
      if (!isTaskId(result.id)) return fail(2, "unsupported-row");
      const evaluation = await evaluateResult(result.id, result, false);
      if (evaluation.exit === 2) return evaluation;
      const recordedPass = result.route && result.behavior;
      const observedPass = evaluation.exit === 0;
      if (recordedPass !== observedPass || evaluation.route !== result.route) {
        return fail(1, "label-mismatch");
      }
      labels += 1;
      if (result.behavior) outputs += 1;
      if (batch.side === "base" && recordedPass) baseline += 1;
      if (batch.side === "head" && recordedPass) candidate += 1;
      if (batch.side === "head" && result.id === "service" && result.route === false) {
        serviceMisses += 1;
      }
      if (result.id === "math" && result.loaded.length === 0 && result.route) {
        noLoad += 1;
      }
    }
  }

  const ok =
    labels === 32 &&
    baseline === 16 &&
    candidate === 12 &&
    outputs === 32 &&
    serviceMisses === 4 &&
    noLoad === 8;
  const summary = [
    `labels ${labels}/32`,
    `baseline ${baseline}/16`,
    `candidate ${candidate}/16`,
    `outputs ${outputs}/32`,
    `service-misses ${serviceMisses}`,
    `no-load ${noLoad}`,
    "fixture verification, not a claim that every trial passed",
  ].join("; ");
  return {
    exit: ok ? 0 : 1,
    reason: ok ? "fixture-verified" : "fixture-mismatch",
    route: null,
    order: "skipped",
    output: null,
    projected: [],
    summary,
  };
}

export async function evaluateCase(
  name: string,
  beforeRead: boolean,
): Promise<Evaluation> {
  const spec = SYNTHETIC_CASES[name];
  if (!spec) return fail(2, "invalid-arguments");
  const evaluation = await evaluateResult(
    spec.task,
    {
      id: spec.task,
      calls: spec.events.length,
      route: spec.route,
      behavior: spec.behavior,
      status: spec.status,
      loaded: spec.loaded,
      events: spec.events,
    },
    beforeRead,
  );
  return {
    ...evaluation,
    summary: `case ${spec.name}${beforeRead ? " --before-read" : ""}; origin ${spec.origin}; ${evaluation.summary}`,
  };
}

export function parseArgs(argv: string[]):
  | { mode: "verify"; fixture: string }
  | { mode: "case"; name: string; beforeRead: boolean }
  | { mode: "invalid" } {
  const args = [...argv];
  let fixture = DEFAULT_FIXTURE;
  let beforeRead = false;
  if (args[0] === "verify") args.shift();
  const fixtureFlag = args.indexOf("--fixture");
  if (fixtureFlag >= 0) {
    const value = args[fixtureFlag + 1];
    if (!value || value.startsWith("-")) return { mode: "invalid" };
    fixture = resolve(value);
    args.splice(fixtureFlag, 2);
  }
  if (args.includes("--before-read")) {
    beforeRead = true;
    args.splice(args.indexOf("--before-read"), 1);
  }
  if (args.length === 0) return { mode: "verify", fixture };
  if (args[0] === "case" && args.length === 2 && SYNTHETIC_CASES[args[1] ?? ""]) {
    return { mode: "case", name: args[1]!, beforeRead };
  }
  return { mode: "invalid" };
}

export async function runCli(argv: string[]): Promise<ExitCode> {
  const parsed = parseArgs(argv);
  if (parsed.mode === "invalid") {
    console.error("invalid-arguments");
    return 2;
  }
  const evaluation =
    parsed.mode === "verify"
      ? await verifyFixture(parsed.fixture)
      : await evaluateCase(parsed.name, parsed.beforeRead);
  if (evaluation.exit === 2) {
    console.error(evaluation.reason);
    return 2;
  }
  console.log(evaluation.summary);
  return evaluation.exit;
}

async function main(): Promise<void> {
  process.exitCode = await runCli(process.argv.slice(2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => {
    console.error("technical-error");
    process.exitCode = 2;
  });
}

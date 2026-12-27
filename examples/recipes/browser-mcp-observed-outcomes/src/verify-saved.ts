/**
 * Reopen Om a1/a2 attempt-bound wait observations from saved JSONL (N4 / R6).
 * Does not invent readiness causes or claim live-browser evidence.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { OM_WAIT_SCENARIOS } from "./wait-diagnostics.js";

export interface AttemptBoundWait {
  attemptId: string;
  elapsedMs: number | "unknown";
  remainingMs: number | "unknown";
  ready: boolean | "unknown";
  stopReason: string | "unknown";
}

export interface OmVerifyResult {
  ok: boolean;
  detail: string;
  a1?: AttemptBoundWait;
  a2?: AttemptBoundWait;
}

interface SavedEvent {
  event?: string;
  name?: string;
  runId?: string;
  actual?: unknown;
  metadata?: Record<string, unknown>;
}

const WAIT_SCENARIO_IDS = OM_WAIT_SCENARIOS.map((scenario) => scenario.id);

function fail(detail: string): OmVerifyResult {
  return { ok: false, detail };
}

function resolveTraceFile(traceDirOrFile: string): string | undefined {
  if (traceDirOrFile.endsWith(".jsonl")) return traceDirOrFile;
  const files = readdirSync(traceDirOrFile)
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => path.join(traceDirOrFile, name));
  if (files.length === 0) return undefined;
  files.sort((a, b) => {
    const delta = statSync(b).mtimeMs - statSync(a).mtimeMs;
    return delta !== 0 ? delta : b.localeCompare(a);
  });
  return files[0];
}

function readEvents(
  traceFile: string,
): { ok: true; events: SavedEvent[] } | { ok: false; detail: string } {
  const events: SavedEvent[] = [];
  try {
    for (const line of readFileSync(traceFile, "utf8").split("\n")) {
      if (line.trim() === "") continue;
      const parsed = JSON.parse(line) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { ok: false, detail: "incomplete JSONL row" };
      }
      events.push(parsed as SavedEvent);
    }
  } catch {
    return { ok: false, detail: "malformed JSONL" };
  }
  if (events.length === 0) {
    return { ok: false, detail: "JSONL contains no events" };
  }
  return { ok: true, events };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function comparableTime(
  wait: Record<string, unknown>,
  label: string,
): string | undefined {
  const elapsedMs = finiteNumber(wait.elapsedMs);
  const remainingMs = finiteNumber(wait.remainingMs);
  const budgetMs = finiteNumber(wait.budgetMs);
  if (elapsedMs === undefined || remainingMs === undefined || budgetMs === undefined) {
    return `${label} wait time is missing or non-numeric`;
  }
  if (elapsedMs < 0 || remainingMs < 0 || budgetMs < 0) {
    return `${label} wait time is negative`;
  }
  if (elapsedMs > budgetMs) {
    return `${label} elapsedMs exceeds budgetMs`;
  }
  if (remainingMs !== Math.max(0, budgetMs - elapsedMs)) {
    return `${label} remainingMs is incomparable with elapsedMs/budgetMs`;
  }
  return undefined;
}

function asWait(
  raw: unknown,
  expectedAttemptId: string,
): AttemptBoundWait | { error: string } {
  const wait = asRecord(raw);
  if (!wait) return { error: `${expectedAttemptId} wait facts missing` };
  const timeError = comparableTime(wait, expectedAttemptId);
  if (timeError) return { error: timeError };
  const ready =
    wait.ready === true || wait.ready === false || wait.ready === "unknown"
      ? wait.ready
      : undefined;
  const stopReason =
    typeof wait.stopReason === "string" && wait.stopReason.trim() !== ""
      ? wait.stopReason
      : undefined;
  if (ready === undefined || stopReason === undefined) {
    return { error: `${expectedAttemptId} wait readiness facts missing` };
  }
  return {
    attemptId: expectedAttemptId,
    elapsedMs: wait.elapsedMs as number,
    remainingMs: wait.remainingMs as number,
    ready,
    stopReason,
  };
}

function sameWaitFacts(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
): boolean {
  return (
    left.elapsedMs === right.elapsedMs &&
    left.remainingMs === right.remainingMs &&
    left.budgetMs === right.budgetMs &&
    left.ready === right.ready &&
    left.stopReason === right.stopReason
  );
}

export function verifySavedAttemptWaits(traceDirOrFile: string): OmVerifyResult {
  let traceFile: string | undefined;
  try {
    traceFile = resolveTraceFile(traceDirOrFile);
  } catch {
    return fail("saved trace path is unreadable");
  }
  if (!traceFile) {
    return fail("saved trace JSONL missing");
  }

  const parsed = readEvents(traceFile);
  if (!parsed.ok) return fail(parsed.detail);
  const events = parsed.events;

  const started = events.find((event) => event.event === "run_started");
  if (!started || typeof started.runId !== "string" || started.runId.trim() === "") {
    return fail("run_started identity missing");
  }
  const runId = started.runId;

  const comparisons = events.filter(
    (event) =>
      event.event === "outcome_observed" && event.name === "om.attemptComparison",
  );
  if (comparisons.length === 0) {
    return fail("missing om.attemptComparison outcome");
  }
  if (comparisons.length > 1) {
    return fail("ambiguous om.attemptComparison outcomes");
  }
  const comparison = comparisons[0]!;
  if (comparison.runId !== runId) {
    return fail("om.attemptComparison runId does not match run_started");
  }

  const actual = asRecord(comparison.actual);
  if (!actual) return fail("om.attemptComparison actual facts missing");
  const a1Summary = asRecord(actual.a1);
  const a2Summary = asRecord(actual.a2);
  if (!a1Summary || !a2Summary) {
    return fail("a1/a2 summary records missing from om.attemptComparison");
  }
  if (a1Summary.attemptId !== "a1") {
    return fail("a1 attempt identity does not match saved attempt a1");
  }
  if (a2Summary.attemptId !== "a2") {
    return fail("a2 attempt identity does not match saved attempt a2");
  }
  if (a2Summary.retryOf !== "a1") {
    return fail("a2 retryOf does not match saved attempt a1");
  }

  const attemptStarts = events.filter(
    (event) =>
      event.event === "step_started" &&
      event.runId === runId &&
      typeof event.metadata?.attemptId === "string",
  );
  const a1Starts = attemptStarts.filter((event) => event.metadata?.attemptId === "a1");
  const a2Starts = attemptStarts.filter((event) => event.metadata?.attemptId === "a2");
  if (a1Starts.length !== 1 || a2Starts.length !== 1) {
    return fail("underlying a1/a2 attempt events missing or ambiguous");
  }
  if (a2Starts[0]!.metadata?.retryOf !== "a1") {
    return fail("underlying a2 retryOf does not match a1");
  }

  const waitEvents = new Map<string, Record<string, unknown>>();
  for (const scenarioId of WAIT_SCENARIO_IDS) {
    const matches = events.filter(
      (event) =>
        event.event === "outcome_observed" &&
        event.name === `om.wait.${scenarioId}` &&
        event.runId === runId,
    );
    if (matches.length !== 1) {
      return fail(`underlying wait event om.wait.${scenarioId} missing or ambiguous`);
    }
    const waitActual = asRecord(matches[0]!.actual);
    if (!waitActual) {
      return fail(`underlying wait event om.wait.${scenarioId} has no facts`);
    }
    const timeError = comparableTime(waitActual, `om.wait.${scenarioId}`);
    if (timeError) return fail(timeError);
    waitEvents.set(scenarioId, waitActual);
  }

  const summaryWaits = asRecord(actual.waitObservations);
  if (!summaryWaits) {
    return fail("summary waitObservations missing from om.attemptComparison");
  }
  for (const scenarioId of WAIT_SCENARIO_IDS) {
    const summaryWait = asRecord(summaryWaits[scenarioId]);
    const underlying = waitEvents.get(scenarioId);
    if (!summaryWait || !underlying || !sameWaitFacts(summaryWait, underlying)) {
      return fail(`summary waitObservations.${scenarioId} lacks matching underlying event`);
    }
  }

  const a1Wait = asWait(a1Summary.wait, "a1");
  const a2Wait = asWait(a2Summary.wait, "a2");
  if ("error" in a1Wait) return fail(a1Wait.error);
  if ("error" in a2Wait) return fail(a2Wait.error);

  const bound = asRecord(actual.attemptBoundWaits);
  const boundA1 = asRecord(bound?.a1);
  const boundA2 = asRecord(bound?.a2);
  const a1WaitRecord = asRecord(a1Summary.wait);
  const a2WaitRecord = asRecord(a2Summary.wait);
  if (
    !boundA1 ||
    !boundA2 ||
    !a1WaitRecord ||
    !a2WaitRecord ||
    !sameWaitFacts(boundA1, a1WaitRecord) ||
    !sameWaitFacts(boundA2, a2WaitRecord)
  ) {
    return fail("attemptBoundWaits do not match a1/a2 wait facts");
  }

  return {
    ok: true,
    detail: "a1/a2 attempt-bound wait/readiness facts present on reopen",
    a1: a1Wait,
    a2: a2Wait,
  };
}

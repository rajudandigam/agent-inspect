import { readFile } from "node:fs/promises";
import path from "node:path";

import { extractOutcomesFromTraceEvents } from "../outcomes/extract.js";
import { parseTraceJsonl } from "../read-trace.js";
import { validateEvent } from "../storage.js";
import { computeCohortRunMetricsFromEvents } from "../cohort/metrics.js";
import type { CohortRunMetrics } from "../cohort/types.js";
import type { SessionRunRecord } from "../sessions/types.js";
import type { TraceEvent } from "../types.js";
import type { GateCheckResult, RunGateOptions } from "./types.js";

function percentile(values: number[], p: number): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx];
}

function hasThresholds(options: RunGateOptions): boolean {
  return (
    options.maxErrorRate !== undefined ||
    options.maxP95DurationMs !== undefined ||
    (options.forbidTools?.length ?? 0) > 0 ||
    (options.requireObservations?.length ?? 0) > 0
  );
}

export function gateHasThresholds(options: RunGateOptions): boolean {
  return hasThresholds(options);
}

interface EvaluatedGateRun {
  runId: string;
  filePath: string;
  events: TraceEvent[];
  metrics: CohortRunMetrics;
}

function observationStatusFromScopedEvents(
  scoped: readonly TraceEvent[],
  name: string,
): "passed" | "failed" | "missing" {
  const outcomes = extractOutcomesFromTraceEvents([...scoped]);
  const match = outcomes.find((item) => item.name === name);
  if (!match) return "missing";
  return match.status === "passed" ? "passed" : "failed";
}

function runIdsFromEvents(events: readonly TraceEvent[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const event of events) {
    if (typeof event.runId !== "string" || event.runId.trim() === "") continue;
    if (seen.has(event.runId)) continue;
    seen.add(event.runId);
    ids.push(event.runId);
  }
  return ids;
}

async function loadScopedGateRuns(
  runs: readonly SessionRunRecord[],
): Promise<{ evaluatedRuns: EvaluatedGateRun[]; readErrors: string[] }> {
  const evaluatedRuns: EvaluatedGateRun[] = [];
  const readErrors: string[] = [];
  const fileCache = new Map<string, TraceEvent[]>();
  const failedFiles = new Set<string>();
  const seenRunKeys = new Set<string>();

  for (const run of runs) {
    if (run.filePath === undefined) continue;
    const resolvedPath = path.resolve(run.filePath);
    if (failedFiles.has(resolvedPath)) continue;

    let events = fileCache.get(resolvedPath);
    if (events === undefined) {
      try {
        const raw = await readFile(run.filePath, "utf-8");
        events = parseTraceJsonl(raw, { validate: validateEvent }).events;
        fileCache.set(resolvedPath, events);
      } catch (error) {
        failedFiles.add(resolvedPath);
        const message = error instanceof Error ? error.message : String(error);
        readErrors.push(`File ${run.filePath}: ${message}`);
        continue;
      }
    }

    const internalRunIds = runIdsFromEvents(events);
    if (internalRunIds.length === 0) {
      const key = `${resolvedPath}\0${run.runId}`;
      if (seenRunKeys.has(key)) continue;
      seenRunKeys.add(key);
      evaluatedRuns.push({
        runId: run.runId,
        filePath: run.filePath,
        events,
        metrics: computeCohortRunMetricsFromEvents({
          runId: run.runId,
          events,
          metadata: run.metadata,
          status: run.status,
          durationMs: run.durationMs,
          groupKey: "all",
        }),
      });
      continue;
    }

    const isSingleRunFile = internalRunIds.length === 1;
    for (const internalRunId of internalRunIds) {
      const key = `${resolvedPath}\0${internalRunId}`;
      if (seenRunKeys.has(key)) continue;
      seenRunKeys.add(key);
      const scopedEvents = events.filter((event) => event.runId === internalRunId);
      // Never leak a file-level neighbor's metadata or duration into another
      // run sharing the same JSONL file.
      const allowRecordFallback = isSingleRunFile && run.runId === internalRunId;
      evaluatedRuns.push({
        runId: internalRunId,
        filePath: run.filePath,
        events: scopedEvents,
        metrics: computeCohortRunMetricsFromEvents({
          runId: internalRunId,
          events: scopedEvents,
          ...(allowRecordFallback
            ? {
                metadata: run.metadata,
                status: run.status,
                durationMs: run.durationMs,
              }
            : {}),
          groupKey: "all",
        }),
      });
    }
  }

  return { evaluatedRuns, readErrors };
}

export async function evaluateGateThresholds(
  runs: readonly SessionRunRecord[],
  options: RunGateOptions,
): Promise<{ checks: GateCheckResult[]; readErrors: string[]; runCount: number }> {
  const checks: GateCheckResult[] = [];
  const readErrors: string[] = [];

  if (!hasThresholds(options)) {
    return { checks, readErrors, runCount: 0 };
  }

  if (runs.length === 0) {
    readErrors.push("No trace runs found in the gate directory.");
    return { checks, readErrors, runCount: 0 };
  }

  const loaded = await loadScopedGateRuns(runs);
  readErrors.push(...loaded.readErrors);
  const { evaluatedRuns } = loaded;
  if (readErrors.length > 0) {
    return { checks, readErrors, runCount: evaluatedRuns.length };
  }

  const runMetrics = evaluatedRuns.map((entry) => entry.metrics);

  if (options.maxErrorRate !== undefined) {
    const errors = runMetrics.filter((run) => run.error).length;
    const actual = runMetrics.length > 0 ? (errors / runMetrics.length) * 100 : 0;
    const ok = actual <= options.maxErrorRate;
    checks.push({
      id: "maxErrorRate",
      name: "Max error rate",
      ok,
      expected: options.maxErrorRate,
      actual: Math.round(actual * 10) / 10,
      message: ok
        ? `Error rate ${actual.toFixed(1)}% within limit ${options.maxErrorRate}%`
        : `Error rate ${actual.toFixed(1)}% exceeds limit ${options.maxErrorRate}%`,
    });
  }

  if (options.maxP95DurationMs !== undefined) {
    const durations = runMetrics
      .map((run) => run.durationMs)
      .filter((value): value is number => typeof value === "number");
    const actual = percentile(durations, 95);
    const ok = actual !== undefined && actual <= options.maxP95DurationMs;
    checks.push({
      id: "maxP95Duration",
      name: "Max p95 duration (ms)",
      ok,
      expected: options.maxP95DurationMs,
      actual: actual ?? "n/a",
      message:
        actual === undefined
          ? "No duration samples available for p95 check."
          : ok
            ? `P95 duration ${Math.round(actual)} ms within limit ${options.maxP95DurationMs} ms`
            : `P95 duration ${Math.round(actual)} ms exceeds limit ${options.maxP95DurationMs} ms`,
    });
  }

  for (const tool of options.forbidTools ?? []) {
    let violated = false;
    for (const run of runMetrics) {
      const used =
        run.toolChoices.includes(tool) || run.toolOrdering.includes(tool);
      if (used) {
        violated = true;
        checks.push({
          id: "forbidTool",
          name: `Forbid tool: ${tool}`,
          ok: false,
          expected: `not used`,
          actual: "used",
          runId: run.runId,
          message: `Forbidden tool "${tool}" used in run ${run.runId}`,
        });
      }
    }
    if (!violated) {
      checks.push({
        id: "forbidTool",
        name: `Forbid tool: ${tool}`,
        ok: true,
        message: `Forbidden tool "${tool}" not used`,
      });
    }
  }

  const requireObservations = options.requireObservations ?? [];
  if (requireObservations.length > 0) {
    for (const entry of evaluatedRuns) {
      for (const observation of requireObservations) {
        const status = observationStatusFromScopedEvents(entry.events, observation);
        const ok = status === "passed";
        checks.push({
          id: "requireObservation",
          name: `Require observation: ${observation}`,
          ok,
          expected: "passed",
          actual: status,
          runId: entry.runId,
          message: ok
            ? `Observation "${observation}" passed in run ${entry.runId}`
            : status === "missing"
              ? `Observation "${observation}" missing in run ${entry.runId}`
              : `Observation "${observation}" failed in run ${entry.runId}`,
        });
      }
    }
  }

  return { checks, readErrors, runCount: evaluatedRuns.length };
}

export function checksFromSuiteResult(
  suiteResult: import("../suite/types.js").SuiteRunResult,
): GateCheckResult[] {
  const checks: GateCheckResult[] = [
    {
      id: "suite",
      name: `Suite: ${suiteResult.suiteName}`,
      ok: suiteResult.ok,
      message: suiteResult.ok
        ? `Suite passed (${suiteResult.summary.passed} cases)`
        : `Suite failed (${suiteResult.summary.failed} failed, ${suiteResult.summary.errors} errors)`,
    },
  ];

  for (const suiteCase of suiteResult.cases) {
    if (suiteCase.status === "pass") continue;
    checks.push({
      id: "suite",
      name: `Case: ${suiteCase.id}`,
      ok: false,
      message: suiteCase.message ?? `Case status: ${suiteCase.status}`,
    });
  }

  return checks;
}

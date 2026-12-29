import { extractOutcomesFromTraceEvents } from "@agent-inspect/core/advanced";
import type { TraceEvent } from "@agent-inspect/core/advanced";

const STATUS_ORDER = ["failed", "unknown", "skipped", "passed"] as const;

/**
 * Human-only outcome counts for view/what. Omits names, IDs, and payloads.
 * Returns undefined when the run recorded no observations.
 */
export function formatObservedOutcomeCounts(
  events: readonly TraceEvent[],
  runId: string,
): string | undefined {
  const outcomes = extractOutcomesFromTraceEvents(events).filter(
    (outcome) => outcome.runId === runId,
  );
  if (outcomes.length === 0) return undefined;

  const counts = {
    failed: 0,
    unknown: 0,
    skipped: 0,
    passed: 0,
  };
  for (const outcome of outcomes) {
    counts[outcome.status] += 1;
  }

  const parts = STATUS_ORDER.filter((status) => counts[status] > 0).map(
    (status) => `${counts[status]} ${status}`,
  );
  return `Observed outcomes: ${parts.join(", ")}`;
}

export function printObservedOutcomeCounts(
  events: readonly TraceEvent[],
  runId: string,
): void {
  const line = formatObservedOutcomeCounts(events, runId);
  if (line !== undefined) console.log(line);
}

import type { InspectKind } from "../types/inspect-event.js";
import type {
  PersistedEventStatus,
  PersistedInspectEvent,
} from "../types/persisted-inspect-event.js";
import type {
  TraceCheckContext,
  TraceCheckEvidence,
  TraceCheckFinding,
  TraceCheckRule,
} from "./index.js";

/** @experimental Additive in 6.34. */
export interface TraceContractPrerequisiteSelector {
  kind: InspectKind;
  name: string;
}

/**
 * Opt-in requirement evaluated for every start of a protected action.
 *
 * @experimental Additive in 6.34.
 */
export interface TraceContractPrerequisiteRule {
  action: TraceContractPrerequisiteSelector;
  requires: TraceContractPrerequisiteSelector & { status: "ok" };
  /** Paths that must match within the same run, such as turn or branch. */
  scope: string[];
  reference: {
    /** Reference recorded by the prerequisite. */
    selected: string[];
    /**
     * Actual reference received by the action. When kind and name are omitted,
     * the paths are read from the protected action itself.
     */
    received: {
      kind?: InspectKind;
      name?: string;
      paths: string[];
      /** Links a separate receiver event to its action. */
      link?: { action?: string; receiver?: string };
    };
  };
  reuse: "single-use" | "reusable";
  /** @defaultValue 1 */
  minimumActions?: number;
  /** Path identifying duplicate deliveries of the same grant. */
  grantId?: string;
  /** Explicit link from an action to one prerequisite. */
  link?: { action: string; prerequisite: string };
  /** Explicitly allowed cache alternative with a freshness deadline. */
  cache?: TraceContractPrerequisiteSelector & {
    status: "ok";
    freshUntil: string;
  };
  revocation?: TraceContractPrerequisiteSelector & {
    prerequisitePaths?: string[];
    paths?: string[];
  };
  /**
   * `coverage` proves absence only inside an explicitly complete window.
   * `recorded` rejects absent records and limits that claim to recorded events.
   *
   * @defaultValue "coverage"
   */
  absence?: "coverage" | "recorded";
}

export const PREREQUISITE_RULE_ID = "contract.step.prerequisite";

export type PrerequisiteDecision = "satisfied" | "violated" | "insufficient_evidence";

export interface PrerequisiteIssue {
  code: "unknown_key" | "invalid_value";
  path: string;
  message: string;
}

type Scalar = string | number | boolean;
type Values =
  | { state: "ok"; values: Scalar[]; key: string }
  | { state: "missing"; path: string }
  | { state: "redacted"; path: string };

type Order = "before" | "after" | "unknown";

interface Point {
  time?: number;
  domain?: string;
  seq?: number;
  source: string;
}

interface Item {
  key: string;
  runId: string;
  eventId: string;
  kind: InspectKind;
  name: string;
  status?: PersistedEventStatus;
  start: Point;
  end?: Point;
  attributes: Record<string, unknown>;
  parentId?: string;
  conflicts: Set<string>;
  lifecycleConflict: boolean;
}

interface Candidate {
  item: Item;
  cache: boolean;
  scope: Values;
  reference: Values;
  grant: string;
}

interface Coverage {
  complete: boolean;
  source?: string;
  start?: number;
  end?: number;
  sharedClock: boolean;
}

const KINDS = new Set<string>([
  "RUN", "AGENT", "LLM", "TOOL", "CHAIN", "RETRIEVER", "DECISION",
  "RESULT", "ERROR", "LOGIC", "LOG", "OUTCOME",
]);
const MAX_EVENTS = 100_000;
const MAX_VISITS = 2_000_000;
const MAX_FINDINGS = 2_000;
const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 200) return false;
  if (value === "eventId" || value === "runId" || value === "parentId") return true;
  const parts = value.split(".");
  return (
    parts.length >= 2 &&
    parts.length <= 8 &&
    parts[0] === "attributes" &&
    parts.every((part) => part.length > 0 && !FORBIDDEN.has(part))
  );
}

export function validatePrerequisiteRule(
  value: unknown,
  root = "contract.steps.prerequisite",
): PrerequisiteIssue[] {
  const issues: PrerequisiteIssue[] = [];
  const invalid = (path: string, message: string): void => {
    issues.push({ code: "invalid_value", path, message: `${path} ${message}` });
  };
  const object = (
    input: unknown,
    path: string,
    keys: readonly string[],
  ): Record<string, unknown> | undefined => {
    if (!isRecord(input)) {
      invalid(path, "must be an object.");
      return undefined;
    }
    for (const key of Object.keys(input)) {
      if (!keys.includes(key)) {
        issues.push({
          code: "unknown_key",
          path: `${path}.${key}`,
          message: `${path}.${key} is not a recognized key.`,
        });
      }
    }
    return input;
  };
  const path = (input: unknown, at: string): void => {
    if (!validPath(input)) {
      invalid(at, "must be an attributes path, eventId, runId, or parentId.");
    }
  };
  const paths = (input: unknown, at: string, allowEmpty = false): number | undefined => {
    if (!Array.isArray(input) || input.length > 8 || (!allowEmpty && input.length === 0)) {
      invalid(at, `must be an array of ${allowEmpty ? 0 : 1} to 8 paths.`);
      return undefined;
    }
    input.forEach((entry, index) => path(entry, `${at}[${index}]`));
    return input.length;
  };
  const selector = (
    input: unknown,
    at: string,
    extra: readonly string[] = [],
    success = false,
  ): Record<string, unknown> | undefined => {
    const record = object(input, at, ["kind", "name", ...extra]);
    if (!record) return undefined;
    if (typeof record.kind !== "string" || !KINDS.has(record.kind)) {
      invalid(`${at}.kind`, "must be a recognized event kind.");
    }
    if (typeof record.name !== "string" || record.name.trim() === "" || record.name.length > 200) {
      invalid(`${at}.name`, "must be a non-empty string of at most 200 characters.");
    }
    if (success && record.status !== "ok") {
      invalid(`${at}.status`, 'must explicitly be "ok".');
    }
    return record;
  };

  const rule = object(value, root, [
    "action", "requires", "scope", "reference", "reuse", "minimumActions",
    "grantId", "link", "cache", "revocation", "absence",
  ]);
  if (!rule) return issues;
  selector(rule.action, `${root}.action`);
  selector(rule.requires, `${root}.requires`, ["status"], true);
  paths(rule.scope, `${root}.scope`, true);

  const reference = object(rule.reference, `${root}.reference`, ["selected", "received"]);
  if (reference) {
    const selected = paths(reference.selected, `${root}.reference.selected`);
    const at = `${root}.reference.received`;
    const received = object(reference.received, at, ["kind", "name", "paths", "link"]);
    if (received) {
      const count = paths(received.paths, `${at}.paths`);
      if (selected !== undefined && count !== undefined && selected !== count) {
        invalid(`${at}.paths`, "must have the same number of paths as reference.selected.");
      }
      const separate = received.kind !== undefined || received.name !== undefined;
      if (separate) {
        selector({ kind: received.kind, name: received.name }, at);
      }
      if (received.link !== undefined) {
        const link = object(received.link, `${at}.link`, ["action", "receiver"]);
        if (!separate) invalid(`${at}.link`, "requires a separate receiver event.");
        if (link?.action !== undefined) path(link.action, `${at}.link.action`);
        if (link?.receiver !== undefined) path(link.receiver, `${at}.link.receiver`);
      }
    }
  }

  if (rule.reuse !== "single-use" && rule.reuse !== "reusable") {
    invalid(`${root}.reuse`, 'must be "single-use" or "reusable".');
  }
  if (
    rule.minimumActions !== undefined &&
    (typeof rule.minimumActions !== "number" ||
      !Number.isInteger(rule.minimumActions) ||
      rule.minimumActions < 0 ||
      rule.minimumActions > MAX_EVENTS)
  ) {
    invalid(`${root}.minimumActions`, `must be an integer from 0 to ${MAX_EVENTS}.`);
  }
  if (rule.grantId !== undefined) path(rule.grantId, `${root}.grantId`);
  if (rule.link !== undefined) {
    const link = object(rule.link, `${root}.link`, ["action", "prerequisite"]);
    if (link) {
      path(link.action, `${root}.link.action`);
      path(link.prerequisite, `${root}.link.prerequisite`);
    }
  }
  if (rule.cache !== undefined) {
    const cache = selector(rule.cache, `${root}.cache`, ["status", "freshUntil"], true);
    if (cache) path(cache.freshUntil, `${root}.cache.freshUntil`);
  }
  if (rule.revocation !== undefined) {
    const revocation = selector(rule.revocation, `${root}.revocation`, [
      "prerequisitePaths", "paths",
    ]);
    if (revocation) {
      const a = revocation.prerequisitePaths;
      const b = revocation.paths;
      if (a !== undefined || b !== undefined) {
        const left = paths(a, `${root}.revocation.prerequisitePaths`);
        const right = paths(b, `${root}.revocation.paths`);
        if (left !== undefined && right !== undefined && left !== right) {
          invalid(`${root}.revocation.paths`, "must match the number of prerequisitePaths.");
        }
      }
    }
  }
  if (rule.absence !== undefined && rule.absence !== "coverage" && rule.absence !== "recorded") {
    invalid(`${root}.absence`, 'must be "coverage" or "recorded".');
  }
  return issues;
}

export function clonePrerequisiteRule(
  rule: TraceContractPrerequisiteRule,
): TraceContractPrerequisiteRule {
  return structuredClone(rule);
}

function timeOf(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function stable(value: unknown): string {
  try {
    return JSON.stringify(value) ?? "undefined";
  } catch {
    return "unserializable";
  }
}

function sourceOf(event: PersistedInspectEvent): string {
  return JSON.stringify([event.source?.type ?? "", event.source?.name ?? ""]);
}

function makePoint(
  event: PersistedInspectEvent,
  phase: "start" | "end",
): Point {
  const attrs = isRecord(event.attributes) ? event.attributes : {};
  const order = isRecord(attrs.order) ? attrs.order : undefined;
  const raw =
    phase === "start"
      ? event.startedAt ?? (event.status === "running" ? event.timestamp : undefined)
      : event.endedAt ?? event.timestamp;
  const time = timeOf(raw);
  const seq = order ? finite(order[phase]) : undefined;
  return {
    ...(time !== undefined ? { time } : {}),
    ...(order && typeof order.domain === "string" && order.domain !== ""
      ? { domain: order.domain }
      : {}),
    ...(seq !== undefined ? { seq } : {}),
    source: sourceOf(event),
  };
}

function lifecycleKey(event: PersistedInspectEvent): string {
  const attrs = event.attributes;
  const legacy = attrs?.legacyEvent;
  if (
    (legacy === "step_started" || legacy === "step_completed") &&
    typeof attrs?.stepId === "string"
  ) {
    return JSON.stringify([event.runId, "step", attrs.stepId]);
  }
  return JSON.stringify([event.runId, "event", event.eventId]);
}

function isTerminal(status: PersistedEventStatus | undefined): boolean {
  return status === "ok" || status === "error" || status === "unknown";
}

const IGNORED_ATTRIBUTES = new Set([
  "legacyEvent",
  "legacyCompleteEvent",
  "agent_inspect.delivery_event_base",
  "order",
]);

function project(events: readonly PersistedInspectEvent[]): Item[] {
  const items = new Map<string, Item>();
  for (const event of events) {
    if (event.kind === "RUN") continue;
    const key = lifecycleKey(event);
    const attrs = isRecord(event.attributes) ? event.attributes : {};
    const terminal = isTerminal(event.status);
    const existing = items.get(key);
    if (!existing) {
      const start = makePoint(event, "start");
      const item: Item = {
        key,
        runId: event.runId,
        eventId: event.eventId,
        kind: event.kind,
        name: event.name,
        ...(event.status !== undefined ? { status: event.status } : {}),
        start,
        ...(terminal ? { end: makePoint(event, "end") } : {}),
        attributes: { ...attrs },
        ...(event.parentId !== undefined ? { parentId: event.parentId } : {}),
        conflicts: new Set(),
        lifecycleConflict: false,
      };
      items.set(key, item);
      continue;
    }

    const legacyCompletion = attrs.legacyEvent === "step_completed";
    if (
      attrs.legacyEvent === "step_started" &&
      existing.attributes.legacyEvent === "step_completed"
    ) {
      existing.eventId = event.eventId;
      existing.kind = event.kind;
      existing.name = event.name;
      existing.attributes.legacyEvent = "step_started";
    }
    if (!legacyCompletion) {
      if (existing.kind !== event.kind || existing.name !== event.name) {
        existing.lifecycleConflict = true;
      }
    }
    const start = makePoint(event, "start");
    if (existing.start.time === undefined && start.time !== undefined) {
      existing.start = start;
    } else if (
      existing.start.time !== undefined &&
      start.time !== undefined &&
      existing.start.time !== start.time
    ) {
      existing.lifecycleConflict = true;
    }
    if (existing.start.seq === undefined && start.seq !== undefined) {
      existing.start = {
        ...existing.start,
        ...(start.domain !== undefined ? { domain: start.domain } : {}),
        seq: start.seq,
      };
    } else if (
      existing.start.seq !== undefined &&
      start.seq !== undefined &&
      (existing.start.seq !== start.seq || existing.start.domain !== start.domain)
    ) {
      existing.lifecycleConflict = true;
    }

    if (terminal) {
      const end = makePoint(event, "end");
      if (existing.end === undefined) {
        existing.end = end;
        existing.status = event.status;
      } else if (
        existing.status !== event.status ||
        existing.end.time !== end.time ||
        existing.end.seq !== end.seq ||
        existing.end.domain !== end.domain
      ) {
        existing.lifecycleConflict = true;
      }
    }

    for (const [name, value] of Object.entries(attrs)) {
      if (FORBIDDEN.has(name)) continue;
      if (!Object.prototype.hasOwnProperty.call(existing.attributes, name)) {
        existing.attributes[name] = value;
      } else if (
        !IGNORED_ATTRIBUTES.has(name) &&
        stable(existing.attributes[name]) !== stable(value)
      ) {
        existing.conflicts.add(name);
      }
    }
    if (existing.parentId === undefined && event.parentId !== undefined) {
      existing.parentId = event.parentId;
    } else if (
      event.parentId !== undefined &&
      existing.parentId !== event.parentId &&
      !legacyCompletion
    ) {
      existing.lifecycleConflict = true;
    }
  }
  return [...items.values()];
}

function isRedacted(value: unknown): boolean {
  if (typeof value === "string") {
    return /\[REDACTED|<REDACTED>|^\*{3,}$/i.test(value);
  }
  return isRecord(value) && (value.redacted === true || value.__redacted === true);
}

function readValues(item: Item, paths: readonly string[]): Values {
  const values: Scalar[] = [];
  for (const path of paths) {
    let value: unknown;
    if (path === "eventId") value = item.eventId;
    else if (path === "runId") value = item.runId;
    else if (path === "parentId") value = item.parentId;
    else {
      const parts = path.split(".");
      if (item.conflicts.has(parts[1]!)) return { state: "missing", path };
      value = item.attributes;
      for (const part of parts.slice(1)) {
        if (!isRecord(value) || !Object.prototype.hasOwnProperty.call(value, part)) {
          value = undefined;
          break;
        }
        value = value[part];
      }
    }
    if (isRedacted(value)) return { state: "redacted", path };
    if (
      (typeof value === "string" && value.length > 0 && value.length <= 1024) ||
      (typeof value === "number" && Number.isFinite(value)) ||
      typeof value === "boolean"
    ) {
      values.push(value);
    } else {
      return { state: "missing", path };
    }
  }
  return { state: "ok", values, key: JSON.stringify(values) };
}

function hasPath(item: Item, path: string): boolean {
  if (!path.startsWith("attributes.")) return false;
  let value: unknown = item.attributes;
  for (const part of path.split(".").slice(1)) {
    if (!isRecord(value) || !Object.prototype.hasOwnProperty.call(value, part)) return false;
    value = value[part];
  }
  return true;
}

function matches(item: Item, selector: TraceContractPrerequisiteSelector | undefined): boolean {
  if (!selector || item.kind !== selector.kind) return false;
  if (item.name === selector.name) return true;
  if (selector.kind === "TOOL") {
    if (item.name === `tool:${selector.name}`) return true;
    return item.attributes.toolName === selector.name;
  }
  return false;
}

function add<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function readCoverage(
  events: readonly PersistedInspectEvent[],
  incompleteRead: boolean,
): Map<string, Coverage> {
  const result = new Map<string, Coverage>();
  const declarations = new Map<string, string>();
  for (const event of events) {
    if (event.kind !== "RUN") continue;
    const attrs = event.attributes;
    const metadata = isRecord(attrs?.metadata) ? attrs.metadata : undefined;
    const raw = attrs?.coverage ?? metadata?.coverage;
    if (raw === undefined) continue;
    let coverage: Coverage = { complete: false, sharedClock: false };
    if (isRecord(raw)) {
      const window = isRecord(raw.window) ? raw.window : undefined;
      const start = timeOf(window?.start);
      const end = timeOf(window?.end);
      const source =
        typeof raw.source === "string" && raw.source.trim() !== ""
          ? raw.source.slice(0, 200)
          : undefined;
      coverage = {
        complete:
          raw.status === "complete" &&
          source !== undefined &&
          start !== undefined &&
          end !== undefined &&
          start <= end &&
          !incompleteRead,
        ...(source !== undefined ? { source } : {}),
        ...(start !== undefined ? { start } : {}),
        ...(end !== undefined ? { end } : {}),
        sharedClock: raw.clock === "shared",
      };
    }
    const encoded = stable(raw);
    const previous = declarations.get(event.runId);
    if (previous !== undefined && previous !== encoded) {
      result.set(event.runId, { complete: false, sharedClock: false });
      declarations.set(event.runId, "__conflict__");
      continue;
    }
    if (previous === "__conflict__") continue;
    declarations.set(event.runId, encoded);
    result.set(event.runId, coverage);
  }
  return result;
}

function order(a: Point | undefined, b: Point | undefined, coverage: Coverage | undefined): Order {
  if (!a || !b) return "unknown";
  if (a.domain !== undefined && b.domain !== undefined) {
    if (a.domain !== b.domain) return "unknown";
    if (a.seq !== undefined && b.seq !== undefined) {
      if (a.seq < b.seq) return "before";
      if (a.seq > b.seq) return "after";
      return "unknown";
    }
  }
  if (a.time === undefined || b.time === undefined) return "unknown";
  if (!coverage?.sharedClock && a.source !== b.source) return "unknown";
  if (a.time < b.time) return "before";
  if (a.time > b.time) return "after";
  return "unknown";
}

function evidence(item: Item, path?: string): TraceCheckEvidence {
  return {
    runId: item.runId,
    eventId: item.eventId,
    kind: item.kind,
    name: item.name,
    ...(item.status !== undefined ? { status: item.status } : {}),
    ...(path !== undefined ? { path } : {}),
  };
}

interface Bucket {
  candidates: Candidate[];
  pending: Candidate[];
  cursor: number;
  unresolved: Candidate[];
  failed?: Candidate;
  unfinished?: Candidate;
  unknown?: Candidate;
  conflicting?: Candidate;
  lastConsumed?: Candidate;
  active: Map<string, Candidate>;
  consumedCount: number;
  failedCount: number;
  unknownCount: number;
  conflict: boolean;
  reusableRepresentative?: Candidate;
}

class LimitError extends Error {}

export function evaluatePrerequisites(
  rule: TraceContractPrerequisiteRule,
  context: Pick<TraceCheckContext, "events" | "readerWarnings"> & {
    selectedRun?: { runId: string };
  },
): TraceCheckFinding[] {
  const findings: TraceCheckFinding[] = [];
  const incompleteRead = context.readerWarnings.some(
    (warning) =>
      warning.code === "unknown_schema_rows" ||
      /skip|malformed|invalid|truncat|partial|drop|limit|parse|missing|too_large|conflict/i.test(
        warning.code,
      ),
  );
  const coverageByRun = readCoverage(context.events, incompleteRead);
  const selectedRun = context.selectedRun?.runId;
  const overallCoverage =
    selectedRun !== undefined
      ? coverageByRun.get(selectedRun)
      : coverageByRun.size === 1
        ? [...coverageByRun.values()][0]
        : undefined;

  const emit = (
    decision: PrerequisiteDecision,
    reasonCode: string,
    message: string,
    items: readonly Item[] = [],
    path?: string,
  ): void => {
    if (findings.length >= MAX_FINDINGS) {
      // Preserve the overall decision even when individual findings are bounded.
      if (
        decision !== "satisfied" &&
        !findings.some(
          (finding) =>
            finding.prerequisite?.decision === decision &&
            finding.prerequisite?.reasonCode === "findings_truncated",
        )
      ) {
        findings.push({
          ruleId: PREREQUISITE_RULE_ID,
          severity: "error",
          status: "fail",
          message: "Additional prerequisite findings were omitted by the output limit.",
          evidence: [],
          prerequisite: {
            decision,
            reasonCode: "findings_truncated",
            coverage: overallCoverage?.complete ? "complete" : "unknown",
          },
        });
      }
      return;
    }
    const runId = items[0]?.runId ?? selectedRun;
    const coverage = runId !== undefined ? coverageByRun.get(runId) : overallCoverage;
    findings.push({
      ruleId: PREREQUISITE_RULE_ID,
      severity: decision === "satisfied" ? "info" : "error",
      status: decision === "satisfied" ? "pass" : "fail",
      message,
      actual: {
        decision,
        reasonCode,
        ...(coverage?.source !== undefined ? { coverageSource: coverage.source } : {}),
      },
      evidence: items.slice(0, 8).map((item, index) =>
        evidence(item, index === 0 ? path : undefined),
      ),
      prerequisite: {
        decision,
        reasonCode,
        coverage: coverage?.complete
          ? "complete"
          : coverage !== undefined
            ? "partial"
            : "unknown",
      },
    });
  };

  const issues = validatePrerequisiteRule(rule);
  if (issues.length > 0) {
    emit("insufficient_evidence", "invalid_prerequisite_policy", issues[0]!.message);
    return findings;
  }
  if (context.events.length > MAX_EVENTS) {
    emit(
      "insufficient_evidence",
      "processing_limit",
      `Prerequisite evaluation is limited to ${MAX_EVENTS} events.`,
    );
    return findings;
  }

  try {
    const items = project(context.events);
    const actions: Item[] = [];
    const prerequisites: Item[] = [];
    const receivers: Item[] = [];
    const revocations: Item[] = [];
    const received = rule.reference.received;
    const separate =
      received.kind !== undefined && received.name !== undefined
        ? { kind: received.kind, name: received.name }
        : undefined;

    for (const item of items) {
      if (matches(item, rule.action)) actions.push(item);
      if (matches(item, rule.requires) || (rule.cache && matches(item, rule.cache))) {
        prerequisites.push(item);
      }
      if (separate && matches(item, separate)) receivers.push(item);
      if (rule.revocation && matches(item, rule.revocation)) revocations.push(item);
    }

    const scopeKey = (item: Item, scope: Values): string | undefined =>
      scope.state === "ok" && item.runId !== ""
        ? JSON.stringify([item.runId, scope.key])
        : undefined;
    const bucketKey = (scope: string, reference: Values): string | undefined => {
      if (separate) return scope;
      return reference.state === "ok" ? JSON.stringify([scope, reference.key]) : undefined;
    };

    const buckets = new Map<string, Bucket>();
    const unknownPrerequisites = new Map<string, Item>();
    const unknownReferencePrerequisites = new Map<string, Item>();
    const candidatesByLink = new Map<string, Candidate[]>();
    const grants = new Map<string, Candidate>();
    const consumed = new Set<string>();

    const completionSort = (a: Candidate, b: Candidate): number => {
      const at = a.item.end?.time ?? Number.POSITIVE_INFINITY;
      const bt = b.item.end?.time ?? Number.POSITIVE_INFINITY;
      return at - bt || compareText(a.item.eventId, b.item.eventId);
    };

    const rawCandidates: Candidate[] = prerequisites.map((item) => {
      const scope = readValues(item, rule.scope);
      const reference = readValues(item, rule.reference.selected);
      let grant = item.key;
      if (rule.grantId !== undefined) {
        const id = readValues(item, [rule.grantId]);
        if (id.state === "ok") grant = JSON.stringify([item.runId, "grant", id.key]);
        else item.lifecycleConflict = true;
      }
      return {
        item,
        cache: !matches(item, rule.requires) && matches(item, rule.cache),
        scope,
        reference,
        grant,
      };
    });
    rawCandidates.sort(completionSort);

    for (const candidate of rawCandidates) {
      const previous = grants.get(candidate.grant);
      if (previous) {
        if (
          previous.scope.state !== candidate.scope.state ||
          stable(previous.scope) !== stable(candidate.scope) ||
          stable(previous.reference) !== stable(candidate.reference)
        ) {
          previous.item.lifecycleConflict = true;
        }
        // A failed first delivery does not prevent a later successful delivery.
        if (previous.item.status !== "ok" && candidate.item.status === "ok") {
          candidate.item.lifecycleConflict ||= previous.item.lifecycleConflict;
          grants.set(candidate.grant, candidate);
        }
        continue;
      }
      grants.set(candidate.grant, candidate);
    }

    for (const candidate of grants.values()) {
      const item = candidate.item;
      const scope = scopeKey(item, candidate.scope);
      if (scope === undefined) {
        if (!unknownPrerequisites.has(item.runId)) unknownPrerequisites.set(item.runId, item);
        continue;
      }
      const key = bucketKey(scope, candidate.reference);
      if (key === undefined) {
        if (!unknownReferencePrerequisites.has(scope)) {
          unknownReferencePrerequisites.set(scope, item);
        }
        continue;
      }
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          candidates: [],
          pending: [],
          cursor: 0,
          unresolved: [],

          active: new Map(),
          consumedCount: 0,
          failedCount: 0,
          unknownCount: 0,
          conflict: false,
        };
        buckets.set(key, bucket);
      }
      bucket.candidates.push(candidate);
      if (rule.link) {
        const link = readValues(item, [rule.link.prerequisite]);
        if (link.state === "ok") {
          add(candidatesByLink, JSON.stringify([key, link.key]), candidate);
        }
      }
    }

    const receiverIndex = new Map<string, Item[]>();
    if (separate) {
      const receiverPath = received.link?.receiver ?? "attributes.actionId";
      for (const receiver of receivers) {
        let link = readValues(receiver, [receiverPath]);
        if (
          link.state === "missing" &&
          received.link?.receiver === undefined &&
          receiver.parentId !== undefined
        ) {
          link = readValues(receiver, ["parentId"]);
        }
        if (link.state === "ok") {
          add(receiverIndex, JSON.stringify([receiver.runId, link.key]), receiver);
        }
      }
    }

    const revocationIndex = new Map<string, Item[]>();
    const revocationLeft = rule.revocation?.prerequisitePaths ?? rule.reference.selected;
    const revocationRight = rule.revocation?.paths ?? rule.reference.selected;
    const unknownRevocations = new Map<string, Item>();
    for (const revocation of revocations) {
      const values = readValues(revocation, revocationRight);
      if (values.state === "ok") {
        add(revocationIndex, JSON.stringify([revocation.runId, values.key]), revocation);
      } else if (!unknownRevocations.has(revocation.runId)) {
        unknownRevocations.set(revocation.runId, revocation);
      }
    }

    actions.sort((a, b) => {
      const at = a.start.time ?? Number.POSITIVE_INFINITY;
      const bt = b.start.time ?? Number.POSITIVE_INFINITY;
      return at - bt || compareText(a.runId, b.runId) || compareText(a.eventId, b.eventId);
    });

    let visits = 0;
    const visit = (): void => {
      visits += 1;
      if (visits > MAX_VISITS) throw new LimitError();
    };

    const covered = (action?: Item): boolean => {
      const coverage = action ? coverageByRun.get(action.runId) : overallCoverage;
      if (!coverage?.complete) return false;
      if (!action) return true;
      const time = action.start.time;
      return (
        time !== undefined &&
        coverage.start !== undefined &&
        coverage.end !== undefined &&
        time >= coverage.start &&
        time <= coverage.end
      );
    };

    const absence = (
      reason: string,
      message: string,
      action: Item | undefined,
      related: readonly Item[] = [],
    ): void => {
      const evidenceItems = action ? [action, ...related] : [...related];
      if (covered(action)) {
        emit("violated", reason, message, evidenceItems);
      } else if (rule.absence === "recorded") {
        emit(
          "violated",
          reason,
          `${message} This claim is limited to the recorded events.`,
          evidenceItems,
        );
      } else {
        emit(
          "insufficient_evidence",
          "coverage_incomplete",
          `${message} The recorded coverage does not establish absence.`,
          evidenceItems,
        );
      }
    };

    const revocationState = (
      candidate: Candidate,
      action: Item,
    ): { state: "none" | "revoked" | "unknown"; item?: Item } => {
      if (!rule.revocation) return { state: "none" };
      const unknown = unknownRevocations.get(action.runId);
      const values = readValues(candidate.item, revocationLeft);
      if (values.state !== "ok") return { state: "unknown" };
      const list = revocationIndex.get(JSON.stringify([action.runId, values.key])) ?? [];
      let uncertain = unknown;
      for (const revocation of list) {
        visit();
        const point = revocation.end ?? revocation.start;
        const relation = order(point, action.start, coverageByRun.get(action.runId));
        if (relation === "before") return { state: "revoked", item: revocation };
        if (relation === "unknown") uncertain = revocation;
      }
      return uncertain ? { state: "unknown", item: uncertain } : { state: "none" };
    };

    const cacheState = (candidate: Candidate, action: Item): "fresh" | "stale" | "unknown" => {
      if (!candidate.cache || !rule.cache) return "fresh";
      const value = readValues(candidate.item, [rule.cache.freshUntil]);
      if (value.state !== "ok") return "unknown";
      const deadline = timeOf(value.values[0]);
      const start = action.start.time;
      if (deadline === undefined || start === undefined) return "unknown";
      return start <= deadline ? "fresh" : "stale";
    };

    // Monotonic buckets avoid rescanning repeated prerequisites for every action.
    // If explicit ordering disagrees with timestamps, evaluate the bucket directly
    // within the global work budget.
    // Incremental state is valid only when every later action retains the
    // ordering established for earlier actions.
    const incrementalSafe = new Map<string, boolean>();
    const pointsByRun = new Map<string, Point[]>();
    for (const action of actions) add(pointsByRun, action.runId, action.start);
    for (const prerequisite of prerequisites) {
      add(pointsByRun, prerequisite.runId, prerequisite.end ?? prerequisite.start);
    }
    for (const [runId, points] of pointsByRun) {
      const coverage = coverageByRun.get(runId);
      const first = points[0]!;
      let safe = true;
      const explicit = points.some((point) => point.domain !== undefined);
      for (const point of points) {
        if (!coverage?.sharedClock && point.source !== first.source) safe = false;
        if (
          explicit &&
          (point.domain === undefined ||
            point.seq === undefined ||
            point.domain !== first.domain ||
            point.time === undefined)
        ) {
          safe = false;
        }
      }
      if (safe && explicit) {
        const sorted = [...points].sort((a, b) => a.time! - b.time! || a.seq! - b.seq!);
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i - 1]!.seq! > sorted[i]!.seq!) {
            safe = false;
            break;
          }
        }
      }
      incrementalSafe.set(runId, safe);
    }
    // Actions sharing a timestamp must also follow their explicit sequence.
    for (let i = 1; i < actions.length; i++) {
      const previous = actions[i - 1]!;
      const current = actions[i]!;
      if (
        previous.runId === current.runId &&
        previous.start.seq !== undefined &&
        current.start.seq !== undefined &&
        previous.start.seq > current.start.seq
      ) {
        incrementalSafe.set(current.runId, false);
      }
    }

    const monotonic = new Map<Bucket, boolean>();
    for (const bucket of buckets.values()) {
      bucket.candidates.sort(completionSort);
      let ok = true;
      for (let i = 1; i < bucket.candidates.length; i++) {
        const previous = bucket.candidates[i - 1]!.item;
        const current = bucket.candidates[i]!.item;
        if (
          previous.end?.domain !== current.end?.domain ||
          (previous.end?.seq !== undefined &&
            current.end?.seq !== undefined &&
            previous.end.seq > current.end.seq)
        ) {
          ok = false;
          break;
        }
      }
      monotonic.set(bucket, ok);
      bucket.pending = bucket.candidates;
    }

    const unboundRuns = new Set<string>();

    for (const action of actions) {
      visit();
      const coverage = coverageByRun.get(action.runId);
      if (action.lifecycleConflict) {
        emit(
          "insufficient_evidence",
          "conflicting_records",
          `Action ${action.eventId} has conflicting lifecycle records.`,
          [action],
        );
        unboundRuns.add(action.runId);
        continue;
      }
      const actionScope = readValues(action, rule.scope);
      const scope = scopeKey(action, actionScope);
      if (scope === undefined) {
        emit(
          "insufficient_evidence",
          actionScope.state === "redacted" ? "redacted_scope" : "action_unbound",
          `Action ${action.eventId} cannot be bound to its run and declared scope.`,
          [action],
          actionScope.state === "ok" ? "runId" : actionScope.path,
        );
        unboundRuns.add(action.runId);
        continue;
      }

      let receiverItems: Item[] = [];
      let actual: Values | undefined;
      if (separate) {
        const actionLink = readValues(action, [received.link?.action ?? "eventId"]);
        if (actionLink.state === "ok") {
          receiverItems = receiverIndex.get(JSON.stringify([action.runId, actionLink.key])) ?? [];
        }
        for (const receiver of receiverItems) {
          visit();
          const value = readValues(receiver, received.paths);
          const scopeMismatch = rule.scope.some((scopePath) => {
            if (!hasPath(receiver, scopePath)) return false;
            const left = readValues(receiver, [scopePath]);
            const right = readValues(action, [scopePath]);
            return left.state !== "ok" || right.state !== "ok" || left.key !== right.key;
          });
          if (receiver.lifecycleConflict || scopeMismatch) {
            actual = { state: "missing", path: received.paths[0]! };
            break;
          }
          if (actual === undefined) actual = value;
          else if (stable(actual) !== stable(value)) {
            actual = { state: "missing", path: received.paths[0]! };
            break;
          }
        }
      } else {
        actual = readValues(action, received.paths);
        if (actual.state !== "ok") {
          emit(
            "insufficient_evidence",
            actual.state === "redacted" ? "redacted_reference" : "action_unbound",
            `Action ${action.eventId} has no usable target reference.`,
            [action],
            actual.path,
          );
          unboundRuns.add(action.runId);
          continue;
        }
      }

      const key = bucketKey(scope, actual ?? { state: "missing", path: "" })!;
      const bucket = buckets.get(key);
      let pool: Candidate[] = bucket?.candidates ?? [];
      let linked = false;
      if (rule.link) {
        const link = readValues(action, [rule.link.action]);
        if (link.state === "redacted") {
          emit(
            "insufficient_evidence",
            "redacted_reference",
            `Action ${action.eventId} has a redacted prerequisite link.`,
            [action],
            link.path,
          );
          continue;
        }
        if (link.state === "ok") {
          linked = true;
          pool = candidatesByLink.get(JSON.stringify([key, link.key])) ?? [];
        } else if (
          rule.link.action.startsWith("attributes.") &&
          Object.prototype.hasOwnProperty.call(
            action.attributes,
            rule.link.action.split(".")[1]!,
          )
        ) {
          emit(
            "insufficient_evidence",
            "action_unbound",
            `Action ${action.eventId} has an unusable prerequisite link.`,
            [action],
            rule.link.action,
          );
          continue;
        }
      }

      let eligible: Candidate[] = [];
      let late: Candidate | undefined;
      let failed: Candidate | undefined;
      let uncertain: Candidate | undefined;
      let reused: Candidate | undefined;
      let revoked: Item | undefined;
      let stale: Candidate | undefined;
      let conflicting = false;
      let eligibleCount = 0;

      const consider = (candidate: Candidate): void => {
        visit();
        const item = candidate.item;
        if (item.lifecycleConflict) {
          uncertain ??= candidate;
          return;
        }
        if (item.status !== "ok") {
          if (item.status === "error") failed ??= candidate;
          else if (item.end === undefined) late ??= candidate;
          else uncertain ??= candidate;
          return;
        }
        const relation = order(item.end, action.start, coverage);
        if (relation === "after") {
          late ??= candidate;
          return;
        }
        if (relation === "unknown") {
          uncertain ??= candidate;
          return;
        }
        if (rule.reuse === "single-use" && consumed.has(candidate.grant)) {
          reused ??= candidate;
          return;
        }
        const revocation = revocationState(candidate, action);
        if (revocation.state === "revoked") {
          revoked ??= revocation.item;
          return;
        }
        if (revocation.state === "unknown") {
          uncertain ??= candidate;
          return;
        }
        const freshness = cacheState(candidate, action);
        if (freshness === "stale") {
          stale ??= candidate;
          return;
        }
        if (freshness === "unknown") {
          uncertain ??= candidate;
          return;
        }
        eligibleCount += 1;
        if (eligible.length < 2) eligible.push(candidate);
        if (
          rule.reuse === "reusable" &&
          separate &&
          eligible[0] !== undefined &&
          stable(eligible[0].reference) !== stable(candidate.reference)
        ) {
          conflicting = true;
          if (eligible.length === 2 && eligible[1] !== candidate) {
            if (stable(eligible[1]!.reference) === stable(eligible[0].reference)) {
              eligible[1] = candidate;
            }
          }
        }
      };

      // Use incremental state only when no time-dependent revocation or cache
      // checks are needed and the action does not select an explicit link.
      const incremental =
        bucket !== undefined &&
        !linked &&
        monotonic.get(bucket) === true &&
        incrementalSafe.get(action.runId) === true &&
        rule.revocation === undefined &&
        rule.cache === undefined;

      if (incremental && bucket) {
        const pending: Candidate[] = [];
        const process = (candidate: Candidate): void => {
          visit();
          const item = candidate.item;
          if (item.status === "ok" && !item.lifecycleConflict) {
            const relation = order(item.end, action.start, coverage);
            if (relation !== "before") {
              pending.push(candidate);
              return;
            }
          } else {
            // Failed and unfinished prerequisites remain diagnostic evidence.
            const relation = order(item.start, action.start, coverage);
            if (relation === "after") {
              pending.push(candidate);
              return;
            }
          }

          if (item.lifecycleConflict) {
            bucket.unknownCount += 1;
            bucket.conflicting ??= candidate;
            return;
          }
          if (item.status !== "ok") {
            if (item.status === "error") {
              bucket.failedCount += 1;
              bucket.failed ??= candidate;
            } else if (item.end === undefined) {
              bucket.unfinished ??= candidate;
            } else {
              bucket.unknownCount += 1;
              bucket.unknown ??= candidate;
            }
            return;
          }
          if (rule.reuse === "reusable") {
            if (bucket.reusableRepresentative === undefined) {
              bucket.reusableRepresentative = candidate;
              bucket.active.set(candidate.grant, candidate);
            } else if (
              stable(bucket.reusableRepresentative.reference) !== stable(candidate.reference)
            ) {
              bucket.conflict = true;
              if (bucket.active.size < 2) bucket.active.set(candidate.grant, candidate);
            }
          } else {
            bucket.active.set(candidate.grant, candidate);
          }
        };

        for (const candidate of bucket.unresolved) process(candidate);
        while (bucket.cursor < bucket.pending.length) {
          const candidate = bucket.pending[bucket.cursor]!;
          const point = candidate.item.end ?? candidate.item.start;
          const relation = order(point, action.start, coverage);
          if (relation === "after") break;
          bucket.cursor += 1;
          process(candidate);
        }
        bucket.unresolved = pending;

        for (const candidate of pending) {
          visit();
          if (candidate.item.lifecycleConflict) {
            uncertain ??= candidate;
          } else if (candidate.item.status === "ok") {
            const relation = order(candidate.item.end, action.start, coverage);
            if (relation === "unknown") uncertain ??= candidate;
            else late ??= candidate;
          } else if (candidate.item.status === "error") {
            failed ??= candidate;
          } else {
            late ??= candidate;
          }
        }

        const next = bucket.pending[bucket.cursor];
        if (next) {
          if (next.item.status === "error") failed ??= next;
          else late ??= next;
        }

        uncertain ??= bucket.conflicting ?? bucket.unknown;
        failed ??= bucket.failed;
        late ??= bucket.unfinished;

        eligible = [];
        for (const candidate of bucket.active.values()) {
          if (rule.reuse === "single-use" && consumed.has(candidate.grant)) {
            bucket.active.delete(candidate.grant);
            continue;
          }
          eligible.push(candidate);
          if (eligible.length === 2) break;
        }
        eligibleCount = bucket.active.size;
        conflicting = bucket.conflict;

        if (eligible.length === 0 && bucket.consumedCount > 0) {
          reused = bucket.lastConsumed;
        }
      } else {
        for (const candidate of pool) consider(candidate);
      }

      if (
        rule.reuse === "reusable" &&
        separate &&
        eligible.length > 1 &&
        !conflicting
      ) {
        // Equivalent reusable selections are collapsed in incremental mode.
        const first = eligible[0]!;
        if (eligible.every((candidate) => stable(candidate.reference) === stable(first.reference))) {
          eligible = [first];
          eligibleCount = 1;
        }
      }

      if (conflicting) {
        emit(
          "insufficient_evidence",
          "conflicting_prerequisites",
          `Action ${action.eventId} has conflicting prerequisites in the same scope.`,
          [action, ...eligible.map((candidate) => candidate.item)],
        );
        continue;
      }

      if (eligibleCount > 1) {
        if (rule.reuse === "single-use") unboundRuns.add(action.runId);
        emit(
          "insufficient_evidence",
          "ambiguous_prerequisite",
          `Action ${action.eventId} has multiple eligible prerequisites.`,
          [action, ...eligible.map((candidate) => candidate.item)],
        );
        continue;
      }

      const chosen = eligible[0];
      if (!chosen) {
        if (uncertain) {
          emit(
            "insufficient_evidence",
            uncertain.item.lifecycleConflict ? "conflicting_records" : "ordering_unknown",
            `Action ${action.eventId} cannot establish that its prerequisite completed first.`,
            [action, uncertain.item],
          );
          continue;
        }
        const unknown =
          unknownPrerequisites.get(action.runId) ?? unknownReferencePrerequisites.get(scope);
        if (unknown) {
          emit(
            "insufficient_evidence",
            "prerequisite_unbound",
            `Action ${action.eventId} may match a prerequisite whose scope or reference is unavailable.`,
            [action, unknown],
          );
          continue;
        }
        if (revoked) {
          emit(
            "violated",
            "prerequisite_revoked",
            `The prerequisite for action ${action.eventId} was revoked before the action started.`,
            [action, revoked],
          );
        } else if (reused) {
          emit(
            "violated",
            "prerequisite_reused",
            `Action ${action.eventId} reused a single-use prerequisite.`,
            [action, reused.item],
          );
        } else if (stale) {
          emit(
            "violated",
            "cache_stale",
            `The cache entry for action ${action.eventId} was stale when the action started.`,
            [action, stale.item],
          );
        } else if (late) {
          if (late.item.end === undefined && !covered(action)) {
            emit(
              "insufficient_evidence",
              "prerequisite_completion_missing",
              `The prerequisite for action ${action.eventId} has no recorded completion.`,
              [action, late.item],
            );
          } else {
            emit(
              "violated",
              "prerequisite_too_late",
              `The prerequisite did not complete successfully before action ${action.eventId} started.`,
              [action, late.item],
            );
          }
        } else if (failed) {
          absence(
            "prerequisite_failed",
            `Action ${action.eventId} has no successful prerequisite.`,
            action,
            [failed.item],
          );
        } else {
          absence(
            "prerequisite_missing",
            `No matching prerequisite was recorded for action ${action.eventId}.`,
            action,
          );
        }
        continue;
      }

      if (rule.reuse === "single-use") {
        consumed.add(chosen.grant);
        if (bucket) {
          bucket.consumedCount += 1;
          bucket.lastConsumed = chosen;
          bucket.active.delete(chosen.grant);
        }
      }

      if (uncertain) {
        emit(
          "insufficient_evidence",
          uncertain.item.lifecycleConflict ? "conflicting_records" : "ordering_unknown",
          `Action ${action.eventId} has another prerequisite with uncertain ordering or conflicting records.`,
          [action, chosen.item, uncertain.item],
        );
        continue;
      }
      if (rule.reuse === "single-use" && unboundRuns.has(action.runId)) {
        emit(
          "insufficient_evidence",
          "previous_action_unbound",
          `An earlier unbound action may have consumed the prerequisite for action ${action.eventId}.`,
          [action, chosen.item],
        );
        continue;
      }

      const selected = chosen.reference;
      if (selected.state !== "ok") {
        emit(
          "insufficient_evidence",
          selected.state === "redacted" ? "redacted_reference" : "selection_unavailable",
          `The prerequisite for action ${action.eventId} has no usable selected reference.`,
          [action, chosen.item],
          selected.path,
        );
        continue;
      }
      if (actual === undefined) {
        emit(
          "insufficient_evidence",
          "receiver_missing",
          `No receiver evidence was recorded for action ${action.eventId}.`,
          [action, chosen.item],
        );
        continue;
      }
      if (actual.state !== "ok") {
        emit(
          "insufficient_evidence",
          actual.state === "redacted" ? "redacted_reference" : "receiver_unavailable",
          `Receiver evidence for action ${action.eventId} is unavailable or conflicting.`,
          [action, chosen.item, ...receiverItems],
          actual.path,
        );
        continue;
      }

      let mismatch = -1;
      for (let i = 0; i < selected.values.length; i++) {
        if (selected.values[i] !== actual.values[i]) {
          mismatch = i;
          break;
        }
      }
      if (mismatch >= 0) {
        const revision =
          mismatch > 0 &&
          /revision|version/i.test(rule.reference.selected[mismatch] ?? "");
        emit(
          "violated",
          revision ? "revision_mismatch" : "reference_mismatch",
          revision
            ? `Action ${action.eventId} received a different revision from the selected reference.`
            : `Action ${action.eventId} received a different reference from the selected prerequisite.`,
          [action, chosen.item, ...receiverItems],
          received.paths[mismatch],
        );
        continue;
      }

      emit(
        "satisfied",
        chosen.cache ? "cache_matched" : "prerequisite_matched",
        `Action ${action.eventId} started after its matching prerequisite completed successfully.`,
        [action, chosen.item, ...receiverItems],
      );
    }

    const minimum = rule.minimumActions ?? 1;
    if (actions.length < minimum) {
      absence(
        "minimum_actions",
        `Recorded ${actions.length} protected action(s); at least ${minimum} required.`,
        undefined,
      );
    } else if (actions.length === 0) {
      emit("satisfied", "no_actions_required", "No protected actions were recorded or required.");
    }
  } catch (error) {
    if (!(error instanceof LimitError)) throw error;
    emit(
      "insufficient_evidence",
      "processing_limit",
      "Prerequisite evaluation exceeded its bounded work limit.",
    );
  }

  return findings;
}

export function createPrerequisiteRule(rule: TraceContractPrerequisiteRule): TraceCheckRule {
  const snapshot = structuredClone(rule);
  return {
    id: PREREQUISITE_RULE_ID,
    category: "structure",
    defaultSeverity: "error",
    evaluate(context) {
      return evaluatePrerequisites(snapshot, context);
    },
  };
}

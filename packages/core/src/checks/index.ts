import type { TraceReadResult, TraceReadWarning } from "../readers/index.js";
import { isTraceEvidenceDiscardWarning } from "../readers/index.js";
import type {
  AttributionConfidence,
  InspectNode,
  InspectRunTree,
} from "../types/inspect-event.js";
import {
  ATTRIBUTION_CONFIDENCES,
  ATTRIBUTION_CONFIDENCE_RANK,
  isAttributionConfidence,
} from "../types/inspect-event.js";
import type { PersistedInspectEvent } from "../types/persisted-inspect-event.js";
import { formatProgrammaticDiagnostic } from "../diagnostics/programmatic.js";
import {
  extractOutcomesFromPersistedEvents,
  outcomesMatchingStatus,
  type ObservedOutcomeStatus,
} from "../outcomes/index.js";
import {
  DEFAULT_CREDENTIAL_SENSITIVE_KEYS,
  isCredentialSensitiveKey,
} from "../safety/sensitive-key.js";
import {
  projectLogicalEvents,
  resolveCanonicalToolName,
  getCanonicalToolNameConflict,
  type LogicalProjectionDiagnostic,
  type LogicalTraceEvent,
} from "./logical-events.js";

export type { LogicalProjectionDiagnostic, LogicalTraceEvent } from "./logical-events.js";
export {
  projectLogicalEvents,
  resolveCanonicalToolName,
  getCanonicalToolNameConflict,
  GEN_AI_TOOL_NAME_ATTRIBUTE,
} from "./logical-events.js";
export type {
  DerivedFailureConfidence,
  DerivedFailureFact,
  DerivedFailureRole,
  FailureRoleCounts,
  SemanticParitySummary,
  TraceFacts,
  TraceRelationship,
  TraceRelationshipConfidence,
  TraceRelationshipDiagnostic,
  TraceRelationshipType,
} from "./trace-facts.js";
export {
  buildTraceFacts,
  deriveFailureFacts,
  deriveRelationshipFacts,
  summarizeSemanticParity,
} from "./trace-facts.js";
export type {
  ProgrammaticDiagnosticCode,
  ProgrammaticDiagnosticSpec,
} from "../diagnostics/programmatic.js";
export {
  PROGRAMMATIC_DIAGNOSTIC_SPECS,
  formatProgrammaticDiagnostic,
} from "../diagnostics/programmatic.js";
export {
  DEFAULT_CREDENTIAL_SENSITIVE_KEYS,
  isCredentialSensitiveKey,
  NON_CREDENTIAL_TOKEN_CONFIG_KEYS,
  normalizeSensitiveKey,
} from "../safety/sensitive-key.js";

/**
 * Experimental trace-check finding severity.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export type TraceCheckSeverity = "error" | "warning" | "info";

/**
 * Experimental trace-check rule category.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export type TraceCheckRuleCategory =
  | "run"
  | "tool"
  | "llm"
  | "structure"
  | "baseline"
  | "safety"
  | "reader";

/**
 * Experimental safety finding taxonomy (additive on `TraceCheckFinding`).
 *
 * Distinct from `TraceCheckRuleCategory` (which classifies rules, not findings).
 *
 * @experimental Available through `agent-inspect/checks`; see `docs/SAFETY-POLICY.md`.
 */
export type SafetyFindingCategory =
  | "credential"
  | "personal-data"
  | "identifier"
  | "raw-content"
  | "path"
  | "size"
  | "structure";

/**
 * Experimental detector confidence for safety findings.
 *
 * @experimental Available through `agent-inspect/checks`; see `docs/SAFETY-POLICY.md`.
 */
export type SafetyFindingConfidence = "high" | "medium" | "low";

/**
 * Experimental trace-check finding status.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export type TraceCheckFindingStatus = "pass" | "fail" | "warning";

/**
 * Experimental trace-check aggregate status.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export type TraceCheckStatus = "pass" | "fail" | "error";

/**
 * Experimental stable diagnostic code for check execution and input errors.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export type TraceCheckDiagnosticCode =
  | "AI_CHECK_INVALID_ARGUMENTS"
  | "AI_CHECK_INVALID_CONFIG"
  | "AI_CHECK_CONFIG_LOAD_FAILED"
  | "AI_CHECK_CONFIG_UNKNOWN_KEY"
  | "AI_CHECK_CONFIG_INVALID_VALUE"
  | "AI_CHECK_CONFIG_NO_EFFECTIVE_RULES"
  | "AI_CHECK_NO_RULES_EVALUATED"
  | "AI_CHECK_TRACE_UNREADABLE"
  | "AI_CHECK_UNSUPPORTED_FORMAT"
  | "AI_CHECK_AMBIGUOUS_FORMAT"
  | "AI_CHECK_RUN_SELECTION_REQUIRED"
  | "AI_CHECK_BASELINE_UNREADABLE"
  | "AI_CHECK_BASELINE_INCOMPATIBLE"
  | "AI_CHECK_RULE_FAILED"
  | "AI_CHECK_INTERNAL_ERROR";

/**
 * Experimental evidence pointing at trace data relevant to a finding.
 *
 * Evidence intentionally identifies runs/events/spans and bounded paths rather
 * than embedding raw prompts, outputs, request bodies, headers, or tool payloads.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckEvidence {
  runId?: string;
  eventId?: string;
  parentId?: string;
  traceId?: string;
  spanId?: string;
  kind?: string;
  name?: string;
  status?: string;
  path?: string;
}

/**
 * Experimental finding emitted by a trace-check rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckFinding {
  ruleId: string;
  severity: TraceCheckSeverity;
  status: TraceCheckFindingStatus;
  message: string;
  expected?: unknown;
  actual?: unknown;
  evidence: TraceCheckEvidence[];
  /**
   * Additive safety taxonomy (6.9+). Omitted for non-safety / structural rules.
   *
   * @experimental
   */
  category?: SafetyFindingCategory;
  /**
   * Additive detector confidence (6.9+).
   *
   * @experimental
   */
  confidence?: SafetyFindingConfidence;
  /**
   * Detector id when known (rule id or redaction detector id).
   *
   * @experimental
   */
  detector?: string;
  /**
   * Recommended remediation action (e.g. redact, review, keep).
   *
   * @experimental
   */
  action?: string;
  /**
   * Decision details for the opt-in per-action prerequisite rule.
   *
   * @experimental Additive in 6.34.
   */
  prerequisite?: {
    decision: "satisfied" | "violated" | "insufficient_evidence";
    reasonCode: string;
    coverage: "complete" | "partial" | "unknown";
  };
}

/**
 * Experimental diagnostic emitted when check execution cannot complete normally.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckDiagnostic {
  code: TraceCheckDiagnosticCode;
  message: string;
  severity: TraceCheckSeverity;
  ruleId?: string;
}

/**
 * Experimental input projection for trace checks.
 *
 * The `read` value must come from `agent-inspect/readers` or an equivalent
 * already-normalized `TraceReadResult`. The checks engine does not read files
 * or reparse source payloads.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckInput {
  read: TraceReadResult;
  selectedRun?: InspectRunTree;
  sourceLabel?: string;
}

/**
 * Experimental normalized facts available to trace-check rules.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckFacts {
  format: string;
  runs: readonly InspectRunTree[];
  /**
   * Raw persisted rows (public experimental contract; unchanged meaning).
   */
  events: readonly PersistedInspectEvent[];
  /**
   * Lifecycle-paired projection for built-in semantic/structure rules.
   *
   * @experimental Additive in 6.12.2; formal TraceFacts land in 6.13.
   */
  logicalEvents: readonly LogicalTraceEvent[];
  /**
   * Non-fatal projection notes (ambiguous pairs, remapped parents, etc.).
   *
   * @experimental
   */
  logicalProjectionDiagnostics: readonly LogicalProjectionDiagnostic[];
  readerWarnings: readonly TraceReadWarning[];
  unsupportedFields: readonly string[];
  sourceFiles: readonly string[];
  nodesByEventId: ReadonlyMap<string, InspectNode>;
  childrenByParentId: ReadonlyMap<string, readonly InspectNode[]>;
  rootNodes: readonly InspectNode[];
}

/**
 * Experimental rule evaluation context.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckContext extends TraceCheckFacts {
  selectedRun?: InspectRunTree;
  sourceLabel?: string;
}

/**
 * Experimental trace-check rule definition.
 *
 * Rules are synchronous and pure: they receive normalized facts and return
 * findings without reading files, mutating input, or performing network I/O.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckRule {
  id: string;
  category: TraceCheckRuleCategory;
  defaultSeverity: TraceCheckSeverity;
  evaluate(context: TraceCheckContext): readonly TraceCheckFinding[];
}

/**
 * Experimental options for `runTraceChecks`.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface RunTraceChecksOptions {
  rules?: readonly TraceCheckRule[];
  select?: readonly string[];
  runId?: string;
}

/**
 * Experimental options for the built-in run status rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface RunStatusRuleOptions {
  expected?: "ok" | "error" | "running";
  allowIncomplete?: boolean;
}

/**
 * Experimental options for the built-in run duration rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface RunDurationRuleOptions {
  maxDurationMs: number;
}

/**
 * Experimental options for the built-in max step duration rule.
 */
export interface MaxStepDurationRuleOptions {
  maxDurationMs: number;
}

/**
 * Experimental options for stall detection (running / incomplete events).
 */
export interface StallDetectionRuleOptions {
  /** When true, events with startedAt but no endedAt also fail. */
  requireEndedAt?: boolean;
}

/**
 * Experimental options for the built-in event count rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface RunEventCountRuleOptions {
  kind?: PersistedInspectEvent["kind"];
  min?: number;
  max?: number;
}

/**
 * Experimental options for the built-in run depth rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface RunDepthRuleOptions {
  maxDepth: number;
}

/**
 * Experimental options for the built-in tool usage rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface ToolUsageRuleOptions {
  required?: readonly string[];
  forbidden?: readonly string[];
  allowed?: readonly string[];
  minCount?: number;
  maxCount?: number;
}

/** Kind-aware endpoint for typed step ordering (TOOL / LLM). */
export type StepOrderingKind = "TOOL" | "LLM";

/**
 * Named step endpoint with an explicit event kind.
 *
 * @experimental Available through `agent-inspect/checks`.
 */
export interface StepOrderingEndpoint {
  kind: StepOrderingKind;
  name: string;
}

/**
 * Experimental options for kind-aware step ordering (cross-kind TOOL↔LLM).
 *
 * @experimental Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface StepOrderingRuleOptions {
  before: StepOrderingEndpoint;
  after: StepOrderingEndpoint;
  /**
   * Explicit rule id. Defaults to `step.order`. TraceContract-generated
   * relations use unique ids such as `contract.step.orderRelation.0`.
   */
  id?: string;
  /**
   * Ordering semantics. `first-occurrence` preserves first-occurrence encounter
   * ordering, `happens-before` requires the first before event to finish before
   * the first after event starts, and `all-occurrences` applies that causal
   * boundary to every matching occurrence. When the boundary timestamps tie at
   * millisecond resolution, the causal modes decide by recorded event order.
   *
   * @defaultValue `"first-occurrence"`
   */
  mode?: "first-occurrence" | "happens-before" | "all-occurrences";
  /**
   * When true, missing endpoints of the declared kind fail (instead of
   * vacuously passing). Wrong-kind same-name events do not satisfy the
   * endpoint.
   *
   * @defaultValue `false` (compositional low-level default)
   */
  requireEndpoints?: boolean;
}

/**
 * Experimental options for the built-in tool ordering rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface ToolOrderingRuleOptions {
  before: string;
  after: string;
  /**
   * Explicit rule id. Defaults to `tool.order`. TraceContract-generated
   * adjacent pairs use unique ids such as `contract.tool.order.0`.
   */
  id?: string;
  /**
   * Ordering semantics. `first-occurrence` preserves first-occurrence encounter
   * ordering, `happens-before` requires the first before event to finish before
   * the first after event starts, and `all-occurrences` applies that causal
   * boundary to every matching occurrence. When the boundary timestamps tie at
   * millisecond resolution, the causal modes decide by recorded event order.
   *
   * @defaultValue `"first-occurrence"`
   * @experimental Available through `agent-inspect/checks`.
   */
  mode?: "first-occurrence" | "happens-before" | "all-occurrences";
}

/**
 * Experimental options for the built-in tool failure rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface ToolFailureRuleOptions {
  maxFailures?: number;
  maxRetries?: number;
}

/**
 * Experimental options for the built-in LLM usage rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface LlmUsageRuleOptions {
  allowedModels?: readonly string[];
  allowedProviders?: readonly string[];
  maxCalls?: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  maxTotalTokens?: number;
  maxCachedTokens?: number;
  finishReasons?: readonly string[];
}

/**
 * Experimental options for the built-in structure incomplete rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface StructureIncompleteRuleOptions {
  allowRunning?: boolean;
  requireEndedAtForStarted?: boolean;
}

/**
 * Experimental options for the built-in structure orphan rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface StructureOrphanRuleOptions {
  allowMarkedUnresolved?: boolean;
}

/**
 * Experimental options for the built-in structure relationship rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface StructureRelationshipRuleOptions {
  minConfidence?: AttributionConfidence;
  requireParentBeforeChild?: boolean;
  requireTraceParentSpan?: boolean;
}

/**
 * Experimental options for the built-in structure parallel-width rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface StructureParallelWidthRuleOptions {
  maxChildren?: number;
  maxConcurrent?: number;
}

/**
 * Experimental options shared by built-in signal rules.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceSignalRuleOptions {
  required?: readonly string[];
  forbidden?: readonly string[];
  allowed?: readonly string[];
  minCount?: number;
  maxCount?: number;
}

/**
 * Experimental options for the built-in retrieval signal rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface RetrievalRuleOptions extends TraceSignalRuleOptions {}

/**
 * Experimental options for the built-in guardrail signal rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface GuardrailRuleOptions extends TraceSignalRuleOptions {}

/**
 * Experimental options for the built-in decision signal rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface DecisionRuleOptions extends TraceSignalRuleOptions {}

/**
 * Experimental options for the built-in safety redaction rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface SafetyRedactionRuleOptions {
  sensitiveKeys?: readonly string[];
  redactedMarkers?: readonly string[];
  maxFindings?: number;
}

/**
 * Experimental options for the built-in raw content path rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface SafetyRawContentRuleOptions {
  forbiddenKeys?: readonly string[];
  /**
   * Path prefixes (dot-separated, case-insensitive) whose terminal keys are
   * treated as metrics rather than raw prompts (e.g. `tokenUsage`, `usage`).
   */
  safePathPrefixes?: readonly string[];
  /**
   * When a raw-content key's value is entirely a redaction/hash marker, skip
   * the finding. Partial `[REDACTED] + residual text` still fails.
   */
  redactedMarkers?: readonly string[];
  includeSummaries?: boolean;
  maxFindings?: number;
}

/**
 * Experimental secret pattern used by the built-in secret safety rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface SafetySecretPattern {
  id: string;
  pattern: RegExp;
}

/**
 * Experimental options for the built-in secret pattern safety rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface SafetySecretPatternRuleOptions {
  patterns?: readonly SafetySecretPattern[];
  maxStringLength?: number;
  maxFindings?: number;
}

/**
 * Experimental options for the built-in oversized attribute safety rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface SafetyOversizedAttributeRuleOptions {
  maxStringLength?: number;
  maxArrayLength?: number;
  maxObjectKeys?: number;
  maxSerializedBytes?: number;
  maxFindings?: number;
}

/**
 * Experimental options for the built-in baseline regression rule.
 *
 * The baseline must already be normalized through `agent-inspect/readers` or an
 * equivalent `TraceReadResult`; this rule does not read files or parse traces.
 * `durationToleranceMs` defaults to `0`, meaning exact duration comparison.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface BaselineRegressionRuleOptions {
  baseline: TraceCheckInput;
  baselineRunId?: string;
  durationToleranceMs?: number;
  compareFormat?: boolean;
}

/**
 * Per-rule execution status recorded on every check result.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export type TraceCheckRuleExecutionStatus = "pass" | "warning" | "fail" | "error";

/**
 * Evidence that a specific rule was evaluated (or failed before evaluation).
 *
 * Distinguishes “all intended rules passed” from “no intended rules ran.”
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckRuleExecution {
  ruleId: string;
  category: TraceCheckRule["category"];
  status: TraceCheckRuleExecutionStatus;
  findingCount: number;
  runId?: string;
}

/**
 * Experimental aggregate counts for trace-check results.
 *
 * `passed` / `failed` / `warnings` count findings. `rulesEvaluated` counts
 * rules that were selected and executed (or attempted).
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckSummary {
  /** Finding count with status pass. */
  passed: number;
  /** Finding count with status fail and severity error. */
  failed: number;
  /** Finding count with warning status or severity. */
  warnings: number;
  /** Diagnostic count with severity error. */
  errors: number;
  rulesEvaluated: number;
  /**
   * Rule-status totals from `ruleExecutions` (independent of finding counts).
   * @experimental Additive; always populated by `runTraceChecks` / contract evaluation.
   */
  rulesPassed: number;
  rulesWarning: number;
  rulesFailed: number;
  rulesError: number;
}

/**
 * Experimental trace-check result.
 *
 * `status: "fail"` means rules ran and at least one error-severity finding
 * failed. `status: "error"` means execution could not complete because of
 * invalid input, invalid rule selection, zero rules selected, or a thrown
 * rule error.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export interface TraceCheckResult {
  ok: boolean;
  status: TraceCheckStatus;
  format: string;
  runId?: string;
  summary: TraceCheckSummary;
  findings: TraceCheckFinding[];
  diagnostics: TraceCheckDiagnostic[];
  ruleExecutions: TraceCheckRuleExecution[];
}

const SEVERITY_RANK: Record<TraceCheckSeverity, number> = {
  error: 0,
  warning: 1,
  info: 2,
};

const STATUS_RANK: Record<TraceCheckFindingStatus, number> = {
  fail: 0,
  warning: 1,
  pass: 2,
};

const CONFIDENCE_RANK = ATTRIBUTION_CONFIDENCE_RANK;

const DEFAULT_SENSITIVE_KEYS = DEFAULT_CREDENTIAL_SENSITIVE_KEYS;

const DEFAULT_RAW_CONTENT_KEYS = [
  "body",
  "headers",
  "input",
  "messages",
  "output",
  "payload",
  "prompt",
  "requestbody",
  "request_body",
  "responsebody",
  "response_body",
  "rawprompt",
  "raw_prompt",
  "rawoutput",
  "raw_output",
  "toolinput",
  "tool_input",
  "tooloutput",
  "tool_output",
  // Framework / agent metadata that carries user or task text
  "currenttask",
  "current_task",
  "task",
  "userinput",
  "user_input",
  "requesttext",
  "request_text",
  "conversationtext",
  "conversation_text",
];

/** Parent path segments that hold token/usage metrics, not prompts. */
const DEFAULT_SAFE_RAW_CONTENT_PATH_PREFIXES = [
  "tokenUsage",
  "usage",
  "tokens",
] as const;

const SAFE_USAGE_LEAF_KEYS = new Set([
  "input",
  "output",
  "total",
  "cached",
  "cachewrite",
  "cache_write",
  "reasoning",
  "input_tokens",
  "inputtokens",
  "output_tokens",
  "outputtokens",
  "total_tokens",
  "totaltokens",
  "prompt_tokens",
  "prompttokens",
  "completion_tokens",
  "completiontokens",
  "cache_read",
  "cacheread",
  "cache_creation",
  "cachecreation",
  "reasoning_tokens",
  "reasoningtokens",
]);

const DEFAULT_SECRET_PATTERNS: readonly SafetySecretPattern[] = [
  { id: "bearer-token", pattern: /Bearer\s+[A-Za-z0-9._~+/-]{12,}=*/ },
  { id: "openai-key", pattern: /sk-[A-Za-z0-9_-]{16,}/ },
  // Stripe + Slack: keep in sync with packages/redact + credential-value-patterns (#520/#528).
  // Non-alnum lookarounds so underscore-adjacent forms (acct_sk_live_…, …_eu) match.
  {
    id: "stripe-key",
    pattern: /(?<![A-Za-z0-9])(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}(?![A-Za-z0-9])/,
  },
  { id: "slack-token", pattern: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/ },
  { id: "aws-access-key", pattern: /AKIA[0-9A-Z]{16}/ },
  { id: "github-token", pattern: /gh[opsu]_[A-Za-z0-9_]{20,}/ },
  // Keep in sync with packages/redact/src/key-value-secret.ts (KEY_VALUE_SECRET_PATTERN_SOURCE).
  {
    id: "key-value-secret",
    pattern:
      /\b(?:api[_-]?key|internal[_-]?token|access[_-]?token|auth[_-]?token|password|secret|token)=(?!\[(?:REDACTED|HASH:(?:[0-9a-f]{8}|unknown))\](?![^\s"'\\&#?]))([^\s"'\\]{8,})/i,
  },
];

type EventValueEntry = {
  event: PersistedInspectEvent;
  path: string;
  key?: string;
  value: unknown;
};

function compareStrings(a: string | undefined, b: string | undefined): number {
  return (a ?? "").localeCompare(b ?? "");
}

function diagnostic(
  code: TraceCheckDiagnosticCode,
  message: string,
  ruleId?: string,
): TraceCheckDiagnostic {
  return {
    code,
    message,
    severity: "error",
    ...(ruleId ? { ruleId } : {}),
  };
}

function emptySummary(): TraceCheckSummary {
  return {
    passed: 0,
    failed: 0,
    warnings: 0,
    errors: 0,
    rulesEvaluated: 0,
    rulesPassed: 0,
    rulesWarning: 0,
    rulesFailed: 0,
    rulesError: 0,
  };
}

function errorResult(
  input: TraceCheckInput,
  diagnostics: readonly TraceCheckDiagnostic[],
  selectedRun?: InspectRunTree,
  ruleExecutions: readonly TraceCheckRuleExecution[] = [],
): TraceCheckResult {
  return {
    ok: false,
    status: "error",
    format: input.read.format,
    ...(selectedRun ? { runId: selectedRun.runId } : {}),
    summary: {
      ...emptySummary(),
      errors: diagnostics.filter((item) => item.severity === "error").length,
      rulesEvaluated: ruleExecutions.length,
      rulesPassed: ruleExecutions.filter((item) => item.status === "pass").length,
      rulesWarning: ruleExecutions.filter((item) => item.status === "warning").length,
      rulesFailed: ruleExecutions.filter((item) => item.status === "fail").length,
      rulesError: ruleExecutions.filter((item) => item.status === "error").length,
    },
    findings: [],
    diagnostics: [...diagnostics],
    ruleExecutions: [...ruleExecutions],
  };
}

function flattenNodes(nodes: readonly InspectNode[]): InspectNode[] {
  return nodes.flatMap((node) => [node, ...flattenNodes(node.children)]);
}

function buildFacts(input: TraceCheckInput, selectedRun?: InspectRunTree): TraceCheckFacts {
  const scopedRuns = selectedRun ? [selectedRun] : input.read.runs;
  const scopedRunIds = new Set(scopedRuns.map((run) => run.runId));
  const scopedEvents =
    selectedRun === undefined
      ? input.read.events
      : input.read.events.filter((event) => scopedRunIds.has(event.runId));
  const nodes = flattenNodes(scopedRuns.flatMap((run) => run.children));
  const nodesByEventId = new Map<string, InspectNode>();
  const childrenByParentId = new Map<string, InspectNode[]>();

  for (const node of nodes) {
    nodesByEventId.set(node.event.eventId, node);
    const parentId = node.event.parentId;
    if (parentId) {
      const children = childrenByParentId.get(parentId) ?? [];
      children.push(node);
      childrenByParentId.set(parentId, children);
    }
  }

  const projection = projectLogicalEvents(scopedEvents);
  return {
    format: input.read.format,
    runs: Object.freeze([...input.read.runs]),
    events: Object.freeze([...scopedEvents]),
    logicalEvents: projection.logicalEvents,
    logicalProjectionDiagnostics: projection.diagnostics,
    readerWarnings: Object.freeze([...input.read.warnings]),
    unsupportedFields: Object.freeze([...input.read.unsupportedFields]),
    sourceFiles: Object.freeze([...input.read.sourceFiles]),
    nodesByEventId,
    childrenByParentId,
    rootNodes: Object.freeze(scopedRuns.flatMap((run) => run.children)),
  };
}

function resolveSelectedRun(
  input: TraceCheckInput,
  runId?: string,
): { run?: InspectRunTree; diagnostics: TraceCheckDiagnostic[] } {
  if (input.selectedRun) {
    if (runId && input.selectedRun.runId !== runId) {
      return {
        diagnostics: [
          diagnostic(
            "AI_CHECK_INVALID_ARGUMENTS",
            `Selected run ${input.selectedRun.runId} does not match requested run ${runId}.`,
          ),
        ],
      };
    }
    return { run: input.selectedRun, diagnostics: [] };
  }

  if (runId) {
    const run = input.read.runs.find((candidate) => candidate.runId === runId);
    if (!run) {
      return {
        diagnostics: [
          diagnostic("AI_CHECK_RUN_SELECTION_REQUIRED", `Run not found: ${runId}.`),
        ],
      };
    }
    return { run, diagnostics: [] };
  }

  if (input.read.runs.length === 1) {
    return { run: input.read.runs[0], diagnostics: [] };
  }

  if (input.read.runs.length === 0) {
    return {
      diagnostics: [
        diagnostic(
          "AI_CHECK_RUN_SELECTION_REQUIRED",
          formatProgrammaticDiagnostic(
            "AI_TRACE_CONTRACT_RUN_SELECTION_REQUIRED",
            "No runs are available for checks.",
          ),
        ),
      ],
    };
  }

  return {
    diagnostics: [
      diagnostic(
        "AI_CHECK_RUN_SELECTION_REQUIRED",
        formatProgrammaticDiagnostic("AI_TRACE_CONTRACT_RUN_SELECTION_REQUIRED"),
      ),
    ],
  };
}

function selectRules(
  rules: readonly TraceCheckRule[],
  selectedIds: readonly string[] | undefined,
): { rules: TraceCheckRule[]; diagnostics: TraceCheckDiagnostic[] } {
  const diagnostics: TraceCheckDiagnostic[] = [];
  const byId = new Map<string, TraceCheckRule>();

  for (const rule of rules) {
    if (byId.has(rule.id)) {
      diagnostics.push(
        diagnostic("AI_CHECK_INVALID_CONFIG", `Duplicate trace check rule id: ${rule.id}.`, rule.id),
      );
      continue;
    }
    byId.set(rule.id, rule);
  }

  if (selectedIds && selectedIds.length > 0) {
    const selected = new Set(selectedIds);
    for (const id of selected) {
      if (!byId.has(id)) {
        diagnostics.push(
          diagnostic("AI_CHECK_INVALID_CONFIG", `Unknown trace check rule id: ${id}.`, id),
        );
      }
    }
    return {
      rules: [...byId.values()].filter((rule) => selected.has(rule.id)).sort(compareRules),
      diagnostics,
    };
  }

  return { rules: [...byId.values()].sort(compareRules), diagnostics };
}

function compareRules(a: TraceCheckRule, b: TraceCheckRule): number {
  return a.id.localeCompare(b.id);
}

function eventTimestamp(
  finding: TraceCheckFinding,
  eventById: ReadonlyMap<string, PersistedInspectEvent>,
): string {
  const eventId = finding.evidence[0]?.eventId;
  return eventId ? eventById.get(eventId)?.timestamp ?? "" : "";
}

/** Event-backed allowlist/denylist finding — the causal tool-policy signal (#522 follow-up). */
function isObservedToolPolicyFinding(finding: TraceCheckFinding): boolean {
  return finding.ruleId === "tool.usage" && finding.evidence[0]?.eventId !== undefined;
}

/**
 * Secondary "expected tool missing" findings that often accompany a look-alike
 * allowlist failure (required missing, unfinished argument check).
 */
function isMissingToolConsequenceFinding(finding: TraceCheckFinding): boolean {
  if (finding.evidence[0]?.eventId !== undefined) return false;
  if (finding.ruleId === "tool.usage" && /did not appear/.test(finding.message)) {
    return true;
  }
  return (
    finding.ruleId.startsWith("contract.tool.arguments") &&
    /^No finished tool named /.test(finding.message)
  );
}

function compareFindings(
  eventById: ReadonlyMap<string, PersistedInspectEvent>,
): (a: TraceCheckFinding, b: TraceCheckFinding) => number {
  return (a, b) => {
    if (SEVERITY_RANK[a.severity] !== SEVERITY_RANK[b.severity]) {
      return SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    }
    // Across rules: surface the observed allowlist/denylist cause before
    // secondary "no finished tool" / "required missing" consequences (#522).
    const aPolicy = isObservedToolPolicyFinding(a);
    const bPolicy = isObservedToolPolicyFinding(b);
    const aMissing = isMissingToolConsequenceFinding(a);
    const bMissing = isMissingToolConsequenceFinding(b);
    if (aPolicy && bMissing) return -1;
    if (bPolicy && aMissing) return 1;
    const byRule = a.ruleId.localeCompare(b.ruleId);
    if (byRule !== 0) return byRule;
    if (STATUS_RANK[a.status] !== STATUS_RANK[b.status]) {
      return STATUS_RANK[a.status] - STATUS_RANK[b.status];
    }
    // For tool.usage, prefer event-backed allowlist/denylist findings over
    // run-only "required missing" so the cause sorts first (#522).
    if (a.ruleId === "tool.usage") {
      const aHasEvent = a.evidence[0]?.eventId !== undefined;
      const bHasEvent = b.evidence[0]?.eventId !== undefined;
      if (aHasEvent !== bHasEvent) return aHasEvent ? -1 : 1;
    }
    const byRun = compareStrings(a.evidence[0]?.runId, b.evidence[0]?.runId);
    if (byRun !== 0) return byRun;
    const byTime = eventTimestamp(a, eventById).localeCompare(eventTimestamp(b, eventById));
    if (byTime !== 0) return byTime;
    const byEvent = compareStrings(a.evidence[0]?.eventId, b.evidence[0]?.eventId);
    if (byEvent !== 0) return byEvent;
    return compareStrings(a.evidence[0]?.path, b.evidence[0]?.path);
  };
}

function normalizeFinding(rule: TraceCheckRule, finding: TraceCheckFinding): TraceCheckFinding {
  return {
    ruleId: finding.ruleId || rule.id,
    severity: finding.severity ?? rule.defaultSeverity,
    status: finding.status,
    message: finding.message,
    ...(finding.expected !== undefined ? { expected: finding.expected } : {}),
    ...(finding.actual !== undefined ? { actual: finding.actual } : {}),
    evidence: [...(finding.evidence ?? [])],
    ...(finding.category !== undefined ? { category: finding.category } : {}),
    ...(finding.confidence !== undefined ? { confidence: finding.confidence } : {}),
    ...(finding.detector !== undefined ? { detector: finding.detector } : {}),
    ...(finding.action !== undefined ? { action: finding.action } : {}),
    ...(finding.prerequisite !== undefined ? { prerequisite: { ...finding.prerequisite } } : {}),
  };
}

function summarize(
  findings: readonly TraceCheckFinding[],
  diagnostics: readonly TraceCheckDiagnostic[],
  ruleExecutions: readonly TraceCheckRuleExecution[],
): TraceCheckSummary {
  return {
    passed: findings.filter((finding) => finding.status === "pass").length,
    failed: findings.filter(
      (finding) => finding.status === "fail" && finding.severity === "error",
    ).length,
    warnings: findings.filter(
      (finding) => finding.status === "warning" || finding.severity === "warning",
    ).length,
    errors: diagnostics.filter((item) => item.severity === "error").length,
    rulesEvaluated: ruleExecutions.length,
    rulesPassed: ruleExecutions.filter((item) => item.status === "pass").length,
    rulesWarning: ruleExecutions.filter((item) => item.status === "warning").length,
    rulesFailed: ruleExecutions.filter((item) => item.status === "fail").length,
    rulesError: ruleExecutions.filter((item) => item.status === "error").length,
  };
}

function classifyRuleExecution(
  findings: readonly TraceCheckFinding[],
  threw: boolean,
): TraceCheckRuleExecutionStatus {
  if (threw) return "error";
  if (findings.some((finding) => finding.status === "fail" && finding.severity === "error")) {
    return "fail";
  }
  if (
    findings.some(
      (finding) => finding.status === "warning" || finding.severity === "warning",
    )
  ) {
    return "warning";
  }
  return "pass";
}

function stringAttr(event: PersistedInspectEvent, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = event.attributes?.[key];
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return undefined;
}

/**
 * Reads a string from `attributes.metadata`. v0.1 traces carry LLM identity
 * (model/provider/finishReason) under nested `metadata`, which the bridge keeps
 * at `attributes.metadata.*` rather than promoting to a top-level attribute the
 * way it promotes tokens to `tokenUsage`. Checks must look there too.
 */
function metadataStringAttr(
  event: PersistedInspectEvent,
  keys: readonly string[],
): string | undefined {
  const metadata = event.attributes?.metadata;
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) {
    return undefined;
  }
  const record = metadata as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return undefined;
}

function numericAttr(event: PersistedInspectEvent, keys: readonly string[]): number | undefined {
  for (const key of keys) {
    const value = event.attributes?.[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return undefined;
}

function booleanAttr(event: PersistedInspectEvent, keys: readonly string[]): boolean | undefined {
  for (const key of keys) {
    const value = event.attributes?.[key];
    if (typeof value === "boolean") return value;
  }
  return undefined;
}

function stripPrefix(name: string, prefixes: readonly string[]): string {
  for (const prefix of prefixes) {
    if (name.startsWith(prefix)) return name.slice(prefix.length);
  }
  return name;
}

function eventEvidence(event: PersistedInspectEvent, path?: string): TraceCheckEvidence {
  return {
    runId: event.runId,
    eventId: event.eventId,
    parentId: event.parentId,
    traceId: event.trace?.traceId,
    spanId: event.trace?.spanId,
    kind: event.kind,
    name: event.name,
    status: event.status,
    ...(path ? { path } : {}),
  };
}

function runEvidence(run: InspectRunTree | undefined): TraceCheckEvidence[] {
  return run ? [{ runId: run.runId, name: run.name, status: run.status }] : [];
}

interface SafetyFindingMeta {
  category?: SafetyFindingCategory;
  confidence?: SafetyFindingConfidence;
  detector?: string;
  action?: string;
  severity?: TraceCheckSeverity;
  status?: TraceCheckFindingStatus;
}

function failFinding(
  ruleId: string,
  message: string,
  evidence: readonly TraceCheckEvidence[],
  expected?: unknown,
  actual?: unknown,
  meta?: SafetyFindingMeta,
): TraceCheckFinding {
  return {
    ruleId,
    severity: meta?.severity ?? "error",
    status: meta?.status ?? "fail",
    message,
    ...(expected !== undefined ? { expected } : {}),
    ...(actual !== undefined ? { actual } : {}),
    evidence: [...evidence],
    ...(meta?.category !== undefined ? { category: meta.category } : {}),
    ...(meta?.confidence !== undefined ? { confidence: meta.confidence } : {}),
    ...(meta?.detector !== undefined ? { detector: meta.detector } : {}),
    ...(meta?.action !== undefined ? { action: meta.action } : {}),
  };
}

function toolName(event: PersistedInspectEvent): string {
  return resolveCanonicalToolName(event);
}

/** Max code-point annotations shown before truncation (#522 follow-up). */
const MAX_TOOL_NAME_CODEPOINT_DETAILS = 3;
/** Max UTF-8 bytes for the escaped tool-name preview inside finding messages (N7). */
const MAX_TOOL_NAME_PREVIEW_BYTES = 120;

function isAsciiLetterCodePoint(codePoint: number): boolean {
  return (
    (codePoint >= 0x41 && codePoint <= 0x5a) || (codePoint >= 0x61 && codePoint <= 0x7a)
  );
}

/** Escape controls/newlines for finding previews; matching still uses the raw name. */
function escapeToolNamePreviewChar(codePoint: number): string {
  if (codePoint === 0x09) return "\\t";
  if (codePoint === 0x0a) return "\\n";
  if (codePoint === 0x0d) return "\\r";
  if (codePoint < 0x20 || codePoint === 0x7f) {
    return `\\u${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
  }
  if (codePoint >= 0x80 && codePoint <= 0x9f) {
    return `\\u${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
  }
  return String.fromCodePoint(codePoint);
}

/**
 * Escaped, byte-bounded preview of a tool name for finding messages.
 * Preserves exact raw matching elsewhere; NFC/NFKC is never applied here.
 */
function previewToolNameForMessage(name: string): {
  preview: string;
  truncated: boolean;
  originalCodePoints: number;
  originalBytes: number;
} {
  const originalBytes = Buffer.byteLength(name, "utf8");
  let originalCodePoints = 0;
  let preview = "";
  let truncated = false;
  for (let index = 0; index < name.length; ) {
    const codePoint = name.codePointAt(index)!;
    const width = codePoint > 0xffff ? 2 : 1;
    originalCodePoints += 1;
    const chunk = escapeToolNamePreviewChar(codePoint);
    if (Buffer.byteLength(preview + chunk, "utf8") > MAX_TOOL_NAME_PREVIEW_BYTES) {
      truncated = true;
      break;
    }
    preview += chunk;
    index += width;
  }
  return { preview, truncated, originalCodePoints, originalBytes };
}

/** Bidi, zero-width, and C0/C1 controls that can hide look-alikes in tool names. */
function isRiskyToolNameCodePoint(codePoint: number): boolean {
  if (codePoint <= 0x1f || (codePoint >= 0x7f && codePoint <= 0x9f)) return true;
  return (
    codePoint === 0x061c ||
    codePoint === 0x200b ||
    codePoint === 0x200c ||
    codePoint === 0x200d ||
    codePoint === 0x200e ||
    codePoint === 0x200f ||
    (codePoint >= 0x202a && codePoint <= 0x202e) ||
    (codePoint >= 0x2066 && codePoint <= 0x2069) ||
    codePoint === 0xfeff
  );
}

function formatCodePointDetail(codePoint: number, index: number): string {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")} at index ${index}`;
}

/**
 * Annotate tool names when mixed ASCII+non-ASCII or bidi/control risks are present
 * so look-alikes stay visible without noise on legitimate non-Latin names (#522).
 * Always uses an escaped, byte-bounded preview so control characters and oversized
 * names cannot inflate finding messages (N7 / Renhua).
 */
function formatToolNameForMessage(name: string): string {
  const { preview, truncated, originalCodePoints, originalBytes } =
    previewToolNameForMessage(name);
  let hasAsciiLetter = false;
  let hasNonAscii = false;
  let hasRisky = false;
  const details: string[] = [];
  for (let index = 0; index < name.length; ) {
    const codePoint = name.codePointAt(index)!;
    const width = codePoint > 0xffff ? 2 : 1;
    if (isAsciiLetterCodePoint(codePoint)) hasAsciiLetter = true;
    const risky = isRiskyToolNameCodePoint(codePoint);
    if (risky) hasRisky = true;
    if (codePoint > 0x7f) {
      hasNonAscii = true;
      details.push(formatCodePointDetail(codePoint, index));
    } else if (risky) {
      details.push(formatCodePointDetail(codePoint, index));
    }
    index += width;
  }
  const lengthNote = truncated
    ? ` truncated preview; ${originalCodePoints} code points / ${originalBytes} bytes`
    : "";
  // Pure non-Latin names (e.g. Japanese) stay unannotated unless bidi/control risk,
  // but still use the escaped/bounded preview.
  if ((!hasRisky && !(hasAsciiLetter && hasNonAscii)) || details.length === 0) {
    if (!truncated && preview === name) return name;
    return truncated ? `"${preview}"… (${lengthNote.trim()})` : preview;
  }
  const shown = details.slice(0, MAX_TOOL_NAME_CODEPOINT_DETAILS);
  const remaining = details.length - shown.length;
  const detailText =
    remaining > 0 ? `${shown.join("; ")}; and ${remaining} more` : shown.join("; ");
  const suffix = truncated ? `;${lengthNote}` : "";
  return `"${preview}${truncated ? "…" : ""}" (contains ${detailText}${suffix})`;
}

function describeRunningEvent(event: PersistedInspectEvent): string {
  if (event.kind === "TOOL") {
    return `tool ${formatToolNameForMessage(resolveCanonicalToolName(event))}`;
  }
  if (event.kind === "LLM") {
    return `llm ${stepEndpointName(event, "LLM")}`;
  }
  return `${event.kind} ${event.name}`;
}

function incompleteRunningMessage(
  prefix: string,
  running: readonly PersistedInspectEvent[],
): string {
  const labels = running.map(describeRunningEvent);
  if (labels.length === 1) {
    return `${prefix}: ${labels[0]} never completed.`;
  }
  return `${prefix}: ${labels.join("; ")}.`;
}

/**
 * Canonical display name for a finished TOOL or LLM step endpoint.
 * TOOL uses {@link resolveCanonicalToolName}; LLM strips common name prefixes.
 */
function stepEndpointName(event: PersistedInspectEvent, kind: StepOrderingKind): string {
  if (kind === "TOOL") return resolveCanonicalToolName(event);
  for (const prefix of ["llm:", "generation:", "transcription:", "speech:"] as const) {
    if (event.name.startsWith(prefix)) return event.name.slice(prefix.length);
  }
  return event.name;
}

function formatStepEndpoint(endpoint: StepOrderingEndpoint): string {
  return `${endpoint.kind} ${endpoint.name}`;
}

function otherKindsForStepName(
  context: TraceCheckContext,
  expectedKind: StepOrderingKind,
  name: string,
): string[] {
  return [
    ...new Set(
      semanticEvents(context)
        .filter((event) => {
          const kind =
            typeof event.kind === "string" ? (event.kind.toUpperCase() as string) : "";
          if (kind === expectedKind) return false;
          if (kind === "TOOL") return resolveCanonicalToolName(event) === name;
          if (kind === "LLM") return stepEndpointName(event, "LLM") === name;
          return (
            event.name === name ||
            event.name === `tool:${name}` ||
            event.name === `llm:${name}` ||
            event.name.endsWith(`:${name}`)
          );
        })
        .map((event) =>
          typeof event.kind === "string" ? event.kind.toUpperCase() : "UNKNOWN",
        ),
    ),
  ].sort();
}

/**
 * Events for built-in semantic/structure rules (logical projection when present).
 * Safety rules continue to walk raw `context.events`.
 */
function semanticEvents(
  context: TraceCheckContext,
): readonly PersistedInspectEvent[] {
  return context.logicalEvents ?? context.events;
}

function llmModel(event: PersistedInspectEvent): string | undefined {
  const keys = ["model", "modelId", "responseModelId", "modelName", "model_name"];
  return (
    stringAttr(event, keys) ??
    metadataStringAttr(event, keys) ??
    stripPrefix(event.name, ["llm:", "generation:", "transcription:", "speech:"])
  );
}

function llmProvider(event: PersistedInspectEvent): string | undefined {
  const keys = ["provider", "providerName", "provider_name"];
  return stringAttr(event, keys) ?? metadataStringAttr(event, keys);
}

function llmFinishReason(event: PersistedInspectEvent): string | undefined {
  const keys = ["finishReason", "rawFinishReason", "finish_reason"];
  return stringAttr(event, keys) ?? metadataStringAttr(event, keys);
}

function retryCount(event: PersistedInspectEvent): number | undefined {
  return numericAttr(event, ["retryCount", "retryAttempt", "retry_attempt", "attempt"]);
}

function finishedEvents(context: TraceCheckContext, kind?: PersistedInspectEvent["kind"]): PersistedInspectEvent[] {
  return semanticEvents(context).filter(
    (event) =>
      (kind === undefined || event.kind === kind) &&
      event.status !== "running",
  );
}

/**
 * All logical tool invocations, including still-running ones.
 * Used for presence, forbidden, allowed, and invocation-count policy.
 */
function toolInvocationEvents(context: TraceCheckContext): PersistedInspectEvent[] {
  return semanticEvents(context).filter((event) => event.kind === "TOOL");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function eventMap(events: readonly PersistedInspectEvent[]): Map<string, PersistedInspectEvent> {
  return new Map(events.map((event) => [event.eventId, event]));
}

function parseEventTime(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function eventStartMs(event: PersistedInspectEvent): number | undefined {
  return parseEventTime(event.startedAt) ?? parseEventTime(event.timestamp);
}

function eventEndMs(event: PersistedInspectEvent): number | undefined {
  const endedAt = parseEventTime(event.endedAt);
  if (endedAt !== undefined) return endedAt;
  const startedAt = eventStartMs(event);
  if (
    startedAt !== undefined &&
    event.durationMs !== undefined &&
    Number.isFinite(event.durationMs)
  ) {
    return startedAt + event.durationMs;
  }
  return undefined;
}

function rowIndexByEventId(events: readonly PersistedInspectEvent[]): Map<string, number> {
  const index = new Map<string, number>();
  for (const [position, event] of events.entries()) {
    if (!index.has(event.eventId)) index.set(event.eventId, position);
  }
  return index;
}

/**
 * Raw trace rows that recorded an event's start (`first`) and completion
 * (`last`). Paired logical events carry both rows in `sourceEventIds`;
 * single-row events map to their own row.
 */
function recordedRowSpan(
  rowIndex: ReadonlyMap<string, number>,
  event: PersistedInspectEvent,
): { first: number; last: number } | undefined {
  const sourceIds: readonly unknown[] =
    "sourceEventIds" in event && Array.isArray(event.sourceEventIds)
      ? event.sourceEventIds
      : [event.eventId];
  const rows: number[] = [];
  for (const id of sourceIds) {
    const row = typeof id === "string" ? rowIndex.get(id) : undefined;
    if (row === undefined) return undefined;
    rows.push(row);
  }
  if (rows.length === 0) return undefined;
  return { first: Math.min(...rows), last: Math.max(...rows) };
}

interface RecordedTieOrder {
  /** Undefined when a tied event's rows cannot be located in the trace. */
  inOrder: boolean | undefined;
  lastFinishedBefore?: PersistedInspectEvent;
  firstStartedAfter?: PersistedInspectEvent;
}

/**
 * Persisted timestamps have millisecond resolution, so steps that start and
 * finish inside one millisecond (scripted or mocked tools) tie on time. The
 * row order is then the only record of what happened first: every tied
 * `before` must have been recorded as finished before any tied `after` was
 * recorded as started.
 */
function recordedTieOrder(
  context: TraceCheckContext,
  tiedBefore: readonly PersistedInspectEvent[],
  tiedAfter: readonly PersistedInspectEvent[],
): RecordedTieOrder {
  const rowIndex = rowIndexByEventId(context.events);
  let lastFinished: { event: PersistedInspectEvent; row: number } | undefined;
  let firstStarted: { event: PersistedInspectEvent; row: number } | undefined;
  for (const event of tiedBefore) {
    const span = recordedRowSpan(rowIndex, event);
    if (span === undefined) return { inOrder: undefined };
    if (lastFinished === undefined || span.last > lastFinished.row) {
      lastFinished = { event, row: span.last };
    }
  }
  for (const event of tiedAfter) {
    const span = recordedRowSpan(rowIndex, event);
    if (span === undefined) return { inOrder: undefined };
    if (firstStarted === undefined || span.first < firstStarted.row) {
      firstStarted = { event, row: span.first };
    }
  }
  if (lastFinished === undefined || firstStarted === undefined) return { inOrder: undefined };
  return {
    inOrder: lastFinished.row < firstStarted.row,
    lastFinishedBefore: lastFinished.event,
    firstStartedAfter: firstStarted.event,
  };
}

function tieResolution(order: RecordedTieOrder): "recorded-order" | "recorded-order-unavailable" {
  return order.inOrder === undefined ? "recorded-order-unavailable" : "recorded-order";
}

/** Explains a tie-broken failure, where the printed timestamps alone look equal. */
function tieMessage(
  order: RecordedTieOrder | undefined,
  beforeLabel: string,
  afterLabel: string,
): string {
  if (order === undefined || order.inOrder === true) return "";
  return order.inOrder === undefined
    ? " Their timestamps tie at the same millisecond and the recorded event order could not be resolved."
    : ` Their timestamps tie at the same millisecond; the recorded event order shows ${afterLabel} started before ${beforeLabel} finished.`;
}

function sortedStrings(values: readonly string[] | undefined): string[] {
  return [...(values ?? [])].sort((a, b) => a.localeCompare(b));
}

function normalizedKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_]/g, "");
}

function lastPathSegment(path: string): string {
  const parts = path.split(".");
  return parts[parts.length - 1] ?? path;
}

function valueType(value: unknown): string {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  return typeof value;
}

function serializedByteLength(value: unknown): number | undefined {
  try {
    return Buffer.byteLength(JSON.stringify(value), "utf-8");
  } catch {
    return undefined;
  }
}

function pushValueEntries(
  entries: EventValueEntry[],
  event: PersistedInspectEvent,
  value: unknown,
  path: string,
  key?: string,
  depth = 0,
): void {
  entries.push({ event, path, key, value });
  if (depth >= 8) return;

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      pushValueEntries(entries, event, item, `${path}.${index}`, String(index), depth + 1);
    }
    return;
  }

  if (!isRecord(value)) return;
  for (const nestedKey of Object.keys(value).sort((a, b) => a.localeCompare(b))) {
    pushValueEntries(
      entries,
      event,
      value[nestedKey],
      `${path}.${nestedKey}`,
      nestedKey,
      depth + 1,
    );
  }
}

function eventValueEntries(
  event: PersistedInspectEvent,
  options: { includeSummaries?: boolean; includeError?: boolean } = {},
): EventValueEntry[] {
  const entries: EventValueEntry[] = [];
  if (event.attributes !== undefined) {
    pushValueEntries(entries, event, event.attributes, "attributes", "attributes");
  }
  if (options.includeSummaries) {
    if (event.inputSummary !== undefined) {
      pushValueEntries(entries, event, event.inputSummary, "inputSummary", "inputSummary");
    }
    if (event.outputSummary !== undefined) {
      pushValueEntries(entries, event, event.outputSummary, "outputSummary", "outputSummary");
    }
  }
  if (options.includeError && event.error !== undefined) {
    pushValueEntries(entries, event, event.error, "error", "error");
  }
  return entries;
}

function limitFindings(
  findings: TraceCheckFinding[],
  maxFindings: number | undefined,
): TraceCheckFinding[] {
  if (maxFindings === undefined || findings.length <= maxFindings) return findings;
  return findings.slice(0, Math.max(0, maxFindings));
}

/**
 * True when the entire string is a library-emitted redaction/hash placeholder —
 * not merely contains a marker beside residual sensitive text, and not an
 * arbitrary `[REDACTED:…]` / `[HASH:…]` payload that can smuggle canaries.
 */
function isFullyRedactedValue(
  value: unknown,
  markers: readonly string[] = ["[REDACTED]", "[REDACTED:"],
): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (trimmed === "[HASH:unknown]") return true;
  if (/^\[HASH:[0-9a-f]{8}\]$/.test(trimmed)) return true;
  for (const marker of markers) {
    // Colon-suffix forms in options are legacy prefix hints, not wildcards.
    if (marker.endsWith(":")) continue;
    if (trimmed === marker) return true;
  }
  return false;
}

function isSensitiveKey(key: string | undefined, sensitiveKeys: readonly string[]): boolean {
  return isCredentialSensitiveKey(key, sensitiveKeys);
}

function isRawContentKey(key: string | undefined, forbiddenKeys: readonly string[]): boolean {
  if (!key) return false;
  const normalized = normalizedKey(key);
  return forbiddenKeys.some((forbidden) => normalized === normalizedKey(forbidden));
}

/**
 * True when the entry is under a metrics path (tokenUsage / usage) whose leaf
 * is a count field — not a raw prompt/output payload.
 */
function isSafeRawContentMetricPath(
  path: string,
  key: string | undefined,
  safePathPrefixes: readonly string[],
): boolean {
  const leaf = normalizedKey(key ?? lastPathSegment(path));
  if (!SAFE_USAGE_LEAF_KEYS.has(leaf)) return false;

  const parts = path.split(".").filter(Boolean);
  if (parts.length < 2) return false;
  const parent = parts[parts.length - 2] ?? "";
  const parentNorm = normalizedKey(parent);
  return safePathPrefixes.some((prefix) => parentNorm === normalizedKey(prefix));
}

function isRawContentPath(
  path: string,
  key: string | undefined,
  forbiddenKeys: readonly string[],
  safePathPrefixes: readonly string[],
): boolean {
  if (isSafeRawContentMetricPath(path, key, safePathPrefixes)) return false;
  return isRawContentKey(key ?? lastPathSegment(path), forbiddenKeys);
}

function parentMarkedUnresolved(event: PersistedInspectEvent): boolean {
  if (
    booleanAttr(event, [
      "parentUnresolved",
      "unresolvedParent",
      "relationshipUnresolved",
      "unresolvedRelationship",
    ]) === true
  ) {
    return true;
  }
  const resolution = stringAttr(event, [
    "parentResolution",
    "relationshipResolution",
    "relationshipStatus",
  ]);
  return resolution === "unresolved" || resolution === "missing-parent";
}

function signalName(
  event: PersistedInspectEvent,
  attributeKeys: readonly string[],
  prefixes: readonly string[],
): string {
  return stringAttr(event, attributeKeys) ?? stripPrefix(event.name, prefixes);
}

function guardrailEvents(context: TraceCheckContext): PersistedInspectEvent[] {
  return finishedEvents(context).filter((event) => {
    const name = event.name.toLowerCase();
    if (name.startsWith("guardrail:") || name.includes(".guardrail.")) return true;
    return stringAttr(event, ["guardrailName", "guardrail", "guardrailId"]) !== undefined;
  });
}

function retryValue(event: PersistedInspectEvent): number {
  return retryCount(event) ?? 0;
}

function eventDurationMs(event: PersistedInspectEvent): number | undefined {
  if (event.durationMs !== undefined) return event.durationMs;
  const start = eventStartMs(event);
  const end = eventEndMs(event);
  return start !== undefined && end !== undefined && end >= start ? end - start : undefined;
}

function treeShape(nodes: readonly InspectNode[]): string[] {
  const lines: string[] = [];
  const visit = (node: InspectNode, path: string) => {
    lines.push(`${path}:${node.event.kind}:${node.event.name}:${node.event.status ?? "unknown"}`);
    node.children.forEach((child, index) => visit(child, `${path}.${index}`));
  };
  nodes.forEach((node, index) => visit(node, String(index)));
  return lines;
}

function statusShape(context: TraceCheckContext): string[] {
  return semanticEvents(context)
    .map((event) => `${event.kind}:${event.name}:${event.status ?? "unknown"}`)
    .sort((a, b) => a.localeCompare(b));
}

function toolShape(context: TraceCheckContext): string[] {
  return finishedEvents(context, "TOOL").map((event) =>
    [
      toolName(event),
      event.status ?? "unknown",
      retryValue(event),
      eventDurationMs(event) ?? "unknown",
    ].join(":"),
  );
}

function llmShape(context: TraceCheckContext): string[] {
  return finishedEvents(context, "LLM").map((event) =>
    [
      llmProvider(event) ?? "unknown",
      llmModel(event) ?? "unknown",
      llmFinishReason(event) ?? "unknown",
      event.tokenUsage?.input ?? 0,
      event.tokenUsage?.output ?? 0,
      event.tokenUsage?.total ?? 0,
      event.tokenUsage?.cached ?? 0,
    ].join(":"),
  );
}

function errorShape(context: TraceCheckContext): string[] {
  return semanticEvents(context)
    .filter((event) => event.status === "error" || event.error !== undefined)
    .map((event) =>
      [
        event.kind,
        event.name,
        event.error?.name ?? "Error",
        event.error?.code ?? "unknown",
      ].join(":"),
    )
    .sort((a, b) => a.localeCompare(b));
}

function retrievalShape(context: TraceCheckContext): string[] {
  return finishedEvents(context, "RETRIEVER")
    .map((event) =>
      signalName(event, ["retrievalName", "retrieverName", "retriever"], ["retriever:", "retrieval:"]),
    )
    .sort((a, b) => a.localeCompare(b));
}

function guardrailShape(context: TraceCheckContext): string[] {
  return guardrailEvents(context)
    .map((event) => signalName(event, ["guardrailName", "guardrail", "guardrailId"], ["guardrail:"]))
    .sort((a, b) => a.localeCompare(b));
}

function firstEvidenceForKind(
  context: TraceCheckContext,
  kind: PersistedInspectEvent["kind"],
  path: string,
): TraceCheckEvidence[] {
  const event = semanticEvents(context).find((candidate) => candidate.kind === kind);
  return event ? [eventEvidence(event, path)] : runEvidence(context.selectedRun);
}

function baselineDiffFinding(
  message: string,
  evidence: readonly TraceCheckEvidence[],
  expected: unknown,
  actual: unknown,
): TraceCheckFinding {
  return failFinding("baseline.regression", message, evidence, expected, actual);
}

/**
 * Create the experimental built-in run status rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createRunStatusRule(options: RunStatusRuleOptions = {}): TraceCheckRule {
  const expected = options.expected ?? "ok";
  const allowIncomplete = options.allowIncomplete === true;
  return {
    id: "run.status",
    category: "run",
    defaultSeverity: "error",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      const actual = context.selectedRun?.status ?? "unknown";
      if (actual !== expected) {
        findings.push(
          failFinding(
            "run.status",
            `Run status ${actual} did not match expected ${expected}.`,
            runEvidence(context.selectedRun),
            expected,
            actual,
          ),
        );
      }
      if (!allowIncomplete) {
        const running = semanticEvents(context).filter((event) => event.status === "running");
        if (running.length > 0) {
          findings.push(
            failFinding(
              "run.status",
              incompleteRunningMessage("Run contains incomplete running events", running),
              running.map((event) => eventEvidence(event)),
              "no running events",
              {
                count: running.length,
                unfinished: running.map(describeRunningEvent),
              },
            ),
          );
        }
      }
      return findings;
    },
  };
}

/**
 * Create the experimental built-in run duration rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createRunDurationRule(options: RunDurationRuleOptions): TraceCheckRule {
  return {
    id: "run.duration",
    category: "run",
    defaultSeverity: "error",
    evaluate(context) {
      const actual = context.selectedRun?.durationMs;
      if (actual === undefined || actual <= options.maxDurationMs) return [];
      return [
        failFinding(
          "run.duration",
          `Run duration ${actual}ms exceeded ${options.maxDurationMs}ms.`,
          runEvidence(context.selectedRun),
          { maxDurationMs: options.maxDurationMs },
          actual,
        ),
      ];
    },
  };
}

/**
 * Fail when any step duration exceeds the configured maximum.
 */
export function createMaxStepDurationRule(options: MaxStepDurationRuleOptions): TraceCheckRule {
  return {
    id: "run.maxStepDuration",
    category: "run",
    defaultSeverity: "error",
    evaluate(context) {
      const over = semanticEvents(context).filter((event) => {
        const duration = eventDurationMs(event);
        return duration !== undefined && duration > options.maxDurationMs;
      });
      if (over.length === 0) return [];
      return [
        failFinding(
          "run.maxStepDuration",
          `${over.length} step(s) exceeded max duration ${options.maxDurationMs}ms.`,
          over.map((event) => eventEvidence(event, "durationMs")),
          { maxDurationMs: options.maxDurationMs },
          over.map((event) => ({
            eventId: event.eventId,
            name: event.name,
            durationMs: eventDurationMs(event),
          })),
        ),
      ];
    },
  };
}

/**
 * Detect stalled runs: running events and optionally started-but-unended events.
 */
export function createStallDetectionRule(
  options: StallDetectionRuleOptions = {},
): TraceCheckRule {
  const requireEndedAt = options.requireEndedAt === true;
  return {
    id: "run.stall",
    category: "run",
    defaultSeverity: "warning",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      const running = semanticEvents(context).filter((event) => event.status === "running");
      if (running.length > 0) {
        findings.push(
          failFinding(
            "run.stall",
            `Found ${running.length} event(s) still running (possible stall).`,
            running.map((event) => eventEvidence(event, "status")),
            "no running events",
            running.length,
          ),
        );
      }
      if (requireEndedAt) {
        const incomplete = semanticEvents(context).filter(
          (event) =>
            event.startedAt !== undefined &&
            event.endedAt === undefined &&
            event.status !== "running",
        );
        if (incomplete.length > 0) {
          findings.push(
            failFinding(
              "run.stall",
              `Found ${incomplete.length} started event(s) without endedAt.`,
              incomplete.map((event) => eventEvidence(event, "endedAt")),
              "endedAt for started events",
              incomplete.length,
            ),
          );
        }
      }
      return findings;
    },
  };
}

/**
 * Require a completed run with no running events.
 */
export function createRequireCompletedRule(): TraceCheckRule {
  return {
    id: "run.requireCompleted",
    category: "run",
    defaultSeverity: "error",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      const runStatus = context.selectedRun?.status;
      if (runStatus === "running") {
        findings.push(
          failFinding(
            "run.requireCompleted",
            "Run is still running.",
            runEvidence(context.selectedRun),
            "completed run",
            runStatus,
          ),
        );
      }
      const running = semanticEvents(context).filter((event) => event.status === "running");
      if (running.length > 0) {
        findings.push(
          failFinding(
            "run.requireCompleted",
            `Run has ${running.length} incomplete running event(s).`,
            running.map((event) => eventEvidence(event, "status")),
            "no running events",
            running.length,
          ),
        );
      }
      return findings;
    },
  };
}

/**
 * Create the experimental built-in event count rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createRunEventCountRule(options: RunEventCountRuleOptions): TraceCheckRule {
  return {
    id: "run.eventCount",
    category: "run",
    defaultSeverity: "error",
    evaluate(context) {
      const count = semanticEvents(context).filter(
        (event) => options.kind === undefined || event.kind === options.kind,
      ).length;
      const findings: TraceCheckFinding[] = [];
      if (options.min !== undefined && count < options.min) {
        findings.push(
          failFinding(
            "run.eventCount",
            `Event count ${count} was below minimum ${options.min}.`,
            runEvidence(context.selectedRun),
            { kind: options.kind, min: options.min },
            count,
          ),
        );
      }
      if (options.max !== undefined && count > options.max) {
        findings.push(
          failFinding(
            "run.eventCount",
            `Event count ${count} exceeded maximum ${options.max}.`,
            runEvidence(context.selectedRun),
            { kind: options.kind, max: options.max },
            count,
          ),
        );
      }
      return findings;
    },
  };
}

/**
 * Create the experimental built-in run depth rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createRunDepthRule(options: RunDepthRuleOptions): TraceCheckRule {
  return {
    id: "run.depth",
    category: "run",
    defaultSeverity: "error",
    evaluate(context) {
      const nodes = [...context.nodesByEventId.values()];
      const maxDepth = nodes.reduce((max, node) => Math.max(max, node.depth), 0);
      if (maxDepth <= options.maxDepth) return [];
      const deepest = nodes.filter((node) => node.depth === maxDepth);
      return [
        failFinding(
          "run.depth",
          `Run depth ${maxDepth} exceeded ${options.maxDepth}.`,
          deepest.map((node) => ({
            runId: node.event.runId,
            eventId: node.event.eventId,
            parentId: node.event.parentId,
            kind: node.event.kind,
            name: node.event.name,
            status: node.event.status,
          })),
          { maxDepth: options.maxDepth },
          maxDepth,
        ),
      ];
    },
  };
}

/**
 * Create the experimental built-in tool usage rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createToolUsageRule(options: ToolUsageRuleOptions): TraceCheckRule {
  return {
    id: "tool.usage",
    category: "tool",
    defaultSeverity: "error",
    evaluate(context) {
      // Policy rules observe invocation, including unfinished/running tools.
      const tools = toolInvocationEvents(context);
      const names = tools.map(toolName);
      const nameSet = new Set(names);
      const findings: TraceCheckFinding[] = [];

      const forbidden = new Set(options.forbidden ?? []);
      // Empty allowlist means "no restriction", not "reject everything".
      const allowed = options.allowed?.length ? new Set(options.allowed) : undefined;
      // Emit allowlist/denylist findings first so the cause precedes secondary
      // missing-required / argument failures when names look identical (#522).
      for (const event of tools) {
        const name = toolName(event);
        const display = formatToolNameForMessage(name);
        const nameConflict = getCanonicalToolNameConflict(event);
        if (nameConflict) {
          findings.push(
            failFinding(
              "tool.usage",
              `Explicit tool name ${formatToolNameForMessage(nameConflict.explicit)} takes precedence over gen_ai.tool.name ${formatToolNameForMessage(nameConflict.semantic)}; both attributes were retained.`,
              [eventEvidence(event)],
              nameConflict.explicit,
              nameConflict.semantic,
              { severity: "warning", status: "warning" },
            ),
          );
        }
        if (forbidden.has(name)) {
          findings.push(
            failFinding(
              "tool.usage",
              `Forbidden tool ${display} appeared.`,
              [eventEvidence(event)],
              "tool absent",
              name,
            ),
          );
        }
        if (allowed && !allowed.has(name)) {
          findings.push(
            failFinding(
              "tool.usage",
              `Tool ${display} is not in the allowed tool set.`,
              [eventEvidence(event)],
              [...allowed].sort(),
              name,
            ),
          );
        }
      }

      for (const required of options.required ?? []) {
        if (!nameSet.has(required)) {
          const otherKinds = [
            ...new Set(
              context.events
                .filter((event) => {
                  const kind = typeof event.kind === "string" ? event.kind.toUpperCase() : "";
                  if (kind === "TOOL") return false;
                  return (
                    resolveCanonicalToolName(event) === required ||
                    event.name === required ||
                    event.name === `tool:${required}` ||
                    event.name.endsWith(`:${required}`)
                  );
                })
                .map((event) =>
                  typeof event.kind === "string" ? event.kind.toUpperCase() : "UNKNOWN",
                ),
            ),
          ].sort();
          const hint =
            otherKinds.length > 0
              ? ` Required name appears under non-TOOL kind(s): ${otherKinds.join(", ")}. tools.required / requiredOrder match TOOL events only.`
              : "";
          findings.push(
            failFinding(
              "tool.usage",
              `Required tool ${formatToolNameForMessage(required)} did not appear.${hint}`,
              runEvidence(context.selectedRun),
              required,
              names,
            ),
          );
        }
      }

      if (options.minCount !== undefined && tools.length < options.minCount) {
        findings.push(
          failFinding("tool.usage", `Tool count ${tools.length} was below minimum ${options.minCount}.`, runEvidence(context.selectedRun), { minCount: options.minCount }, tools.length),
        );
      }
      if (options.maxCount !== undefined && tools.length > options.maxCount) {
        findings.push(
          failFinding("tool.usage", `Tool count ${tools.length} exceeded maximum ${options.maxCount}.`, tools.map((event) => eventEvidence(event)), { maxCount: options.maxCount }, tools.length),
        );
      }

      return findings;
    },
  };
}

/**
 * Kind-aware step ordering over finished TOOL / LLM events.
 *
 * Low-level default: missing endpoints yield no finding when `requireEndpoints`
 * is false (compositional). TraceContract `steps.orderRelations` defaults
 * `requireEndpoints` to true.
 *
 * TOOL-only pairs preserve historical `tool.order*` finding codes and messages
 * used by {@link createToolOrderingRule}.
 *
 * @experimental Available through `agent-inspect/checks`.
 */
export function createStepOrderingRule(options: StepOrderingRuleOptions): TraceCheckRule {
  const bothTools = options.before.kind === "TOOL" && options.after.kind === "TOOL";
  const ruleId = options.id ?? (bothTools ? "tool.order" : "step.order");
  const mode = options.mode ?? "first-occurrence";
  const requireEndpoints = options.requireEndpoints === true;
  const beforeLabel = bothTools ? options.before.name : formatStepEndpoint(options.before);
  const afterLabel = bothTools ? options.after.name : formatStepEndpoint(options.after);
  const subject = bothTools ? "Tool" : "Step";

  return {
    id: ruleId,
    category: bothTools ? "tool" : "structure",
    defaultSeverity: "error",
    evaluate(context) {
      const beforeEvents = finishedEvents(context, options.before.kind).filter(
        (event) => stepEndpointName(event, options.before.kind) === options.before.name,
      );
      const afterEvents = finishedEvents(context, options.after.kind).filter(
        (event) => stepEndpointName(event, options.after.kind) === options.after.name,
      );
      const beforeRunning = semanticEvents(context).filter(
        (event) =>
          event.kind === options.before.kind &&
          event.status === "running" &&
          stepEndpointName(event, options.before.kind) === options.before.name,
      );
      const afterRunning = semanticEvents(context).filter(
        (event) =>
          event.kind === options.after.kind &&
          event.status === "running" &&
          stepEndpointName(event, options.after.kind) === options.after.name,
      );
      // After has started when a finished or still-running occurrence exists.
      const afterStarted = afterEvents.length > 0 || afterRunning.length > 0;
      const afterEvidenceEvent = afterEvents[0] ?? afterRunning[0];

      // Started-but-never-finished before while after has started: unfinished
      // interval. A completed peer must not mask another unfinished occurrence,
      // and a started-but-unterminated after still counts as after-start (#521).
      if (beforeRunning.length > 0 && afterStarted && afterEvidenceEvent !== undefined) {
        const endpointExpected = bothTools
          ? { before: options.before.name, after: options.after.name }
          : { before: options.before, after: options.after };
        return [
          failFinding(
            ruleId,
            `${subject} ${beforeLabel} started but never finished before ${afterLabel} ran.`,
            [
              ...beforeRunning.map((event) => eventEvidence(event)),
              eventEvidence(afterEvidenceEvent),
            ],
            { ...endpointExpected, mode },
            {
              code: bothTools
                ? "tool.order.interval-unresolved"
                : "step.order.interval-unresolved",
              unfinishedBefore: true,
              beforeStatus: "running",
              ...(beforeEvents.length > 0 ? { finishedBeforeMasked: true } : {}),
              ...(afterEvents.length === 0 ? { afterStatus: "running" } : {}),
            },
          ),
        ];
      }

      if (beforeEvents.length === 0 || !afterStarted) {
        if (!requireEndpoints) return [];
        const findings: TraceCheckFinding[] = [];
        if (beforeEvents.length === 0) {
          const otherKinds = otherKindsForStepName(
            context,
            options.before.kind,
            options.before.name,
          );
          const hint =
            otherKinds.length > 0
              ? ` Required name appears under non-${options.before.kind} kind(s): ${otherKinds.join(", ")}.`
              : "";
          findings.push(
            failFinding(
              ruleId,
              `Required ${formatStepEndpoint(options.before)} did not appear.${hint}`,
              runEvidence(context.selectedRun),
              options.before,
              {
                code: bothTools ? "tool.order.missing-endpoint" : "step.order.missing-endpoint",
                endpoint: "before",
                otherKinds,
              },
            ),
          );
        }
        if (!afterStarted) {
          const otherKinds = otherKindsForStepName(
            context,
            options.after.kind,
            options.after.name,
          );
          const hint =
            otherKinds.length > 0
              ? ` Required name appears under non-${options.after.kind} kind(s): ${otherKinds.join(", ")}.`
              : "";
          findings.push(
            failFinding(
              ruleId,
              `Required ${formatStepEndpoint(options.after)} did not appear.${hint}`,
              runEvidence(context.selectedRun),
              options.after,
              {
                code: bothTools ? "tool.order.missing-endpoint" : "step.order.missing-endpoint",
                endpoint: "after",
                otherKinds,
              },
            ),
          );
        }
        return findings;
      }

      // Causal after set always includes unfinished after starts. A finished
      // peer after must not mask an earlier unfinished after (R1 / N3).
      const afterForOrder: PersistedInspectEvent[] = [];
      const afterForOrderIds = new Set<string>();
      for (const event of [...afterEvents, ...afterRunning]) {
        if (afterForOrderIds.has(event.eventId)) continue;
        afterForOrderIds.add(event.eventId);
        afterForOrder.push(event);
      }
      const encounter = [
        ...finishedEvents(context).filter(
          (event) =>
            (event.kind === options.before.kind &&
              stepEndpointName(event, options.before.kind) === options.before.name) ||
            (event.kind === options.after.kind &&
              stepEndpointName(event, options.after.kind) === options.after.name),
        ),
        ...afterRunning.filter(
          (event) =>
            !finishedEvents(context).some((finished) => finished.eventId === event.eventId),
        ),
      ];
      let beforeIndex: number | undefined;
      let afterIndex: number | undefined;
      for (const [position, event] of encounter.entries()) {
        if (
          beforeIndex === undefined &&
          event.kind === options.before.kind &&
          stepEndpointName(event, options.before.kind) === options.before.name
        ) {
          beforeIndex = position;
        }
        if (
          afterIndex === undefined &&
          event.kind === options.after.kind &&
          stepEndpointName(event, options.after.kind) === options.after.name
        ) {
          afterIndex = position;
        }
      }
      if (beforeIndex === undefined || afterIndex === undefined) {
        return [];
      }

      if (mode === "first-occurrence" && beforeIndex >= afterIndex) {
        return [
          failFinding(
            ruleId,
            `${subject} ${beforeLabel} must appear before ${afterLabel}.`,
            [
              eventEvidence(encounter[beforeIndex]!),
              eventEvidence(encounter[afterIndex]!),
            ],
            bothTools
              ? { before: options.before.name, after: options.after.name }
              : { before: options.before, after: options.after },
            bothTools
              ? finishedEvents(context, "TOOL").map(toolName)
              : encounter.map((event) =>
                  event.kind === "TOOL" || event.kind === "LLM"
                    ? `${event.kind}:${stepEndpointName(event, event.kind)}`
                    : event.name,
                ),
          ),
        ];
      }

      const beforeEvent = beforeEvents[0]!;
      // Earliest after start among finished and unfinished afters.
      let afterEvent = afterForOrder[0]!;
      let afterStart = eventStartMs(afterEvent);
      for (const candidate of afterForOrder) {
        const start = eventStartMs(candidate);
        if (start === undefined) continue;
        if (afterStart === undefined || start < afterStart) {
          afterEvent = candidate;
          afterStart = start;
        }
      }
      const beforeEnd = eventEndMs(beforeEvent);
      const unfinishedAfterInvolved = afterRunning.some(
        (event) => event.eventId === afterEvent.eventId,
      );
      const endpointExpected = bothTools
        ? { before: options.before.name, after: options.after.name }
        : { before: options.before, after: options.after };

      if (mode === "happens-before") {
        const expected = {
          ...endpointExpected,
          mode,
          relation: "before.end <= after.start",
        };
        if (
          options.before.kind === options.after.kind &&
          options.before.name === options.after.name
        ) {
          return [
            failFinding(
              ruleId,
              `${subject} ${beforeLabel} cannot causally happen before itself.`,
              [eventEvidence(beforeEvent)],
              expected,
              { code: bothTools ? "tool.order.same-tool" : "step.order.same-step" },
            ),
          ];
        }
        if (beforeEnd === undefined || afterStart === undefined) {
          return [
            failFinding(
              ruleId,
              `${subject} order ${beforeLabel} before ${afterLabel} could not establish causal timing.`,
              [eventEvidence(beforeEvent), eventEvidence(afterEvent)],
              expected,
              {
                code: bothTools
                  ? "tool.order.interval-unresolved"
                  : "step.order.interval-unresolved",
                beforeEndResolved: beforeEnd !== undefined,
                afterStartResolved: afterStart !== undefined,
                ...(unfinishedAfterInvolved ? { unfinishedAfter: true } : {}),
              },
            ),
          ];
        }
        const tie =
          beforeEnd === afterStart
            ? recordedTieOrder(context, [beforeEvent], [afterEvent])
            : undefined;
        if (beforeEnd > afterStart || (tie !== undefined && tie.inOrder !== true)) {
          return [
            failFinding(
              ruleId,
              `${subject} ${beforeLabel} must finish before ${afterLabel} starts.${tieMessage(tie, beforeLabel, afterLabel)}`,
              [eventEvidence(beforeEvent), eventEvidence(afterEvent)],
              expected,
              {
                beforeEndedAt: new Date(beforeEnd).toISOString(),
                afterStartedAt: new Date(afterStart).toISOString(),
                ...(tie !== undefined ? { resolvedBy: tieResolution(tie) } : {}),
                ...(unfinishedAfterInvolved ? { unfinishedAfter: true } : {}),
              },
            ),
          ];
        }
        return [];
      }

      if (mode === "all-occurrences") {
        const expected = {
          ...endpointExpected,
          mode,
          relation: "max(before.end) <= min(after.start)",
        };
        if (
          options.before.kind === options.after.kind &&
          options.before.name === options.after.name
        ) {
          return [
            failFinding(
              ruleId,
              `${subject} ${beforeLabel} cannot causally happen before itself.`,
              [eventEvidence(beforeEvent)],
              expected,
              { code: bothTools ? "tool.order.same-tool" : "step.order.same-step" },
            ),
          ];
        }

        let latestBefore: { event: PersistedInspectEvent; end: number } | undefined;
        let earliestAfter: { event: PersistedInspectEvent; start: number } | undefined;
        let missingBeforeEnds = 0;
        let missingAfterStarts = 0;
        let firstMissingBefore: PersistedInspectEvent | undefined;
        let firstMissingAfter: PersistedInspectEvent | undefined;

        for (const event of beforeEvents) {
          const end = eventEndMs(event);
          if (end === undefined) {
            missingBeforeEnds += 1;
            firstMissingBefore ??= event;
          } else if (latestBefore === undefined || end > latestBefore.end) {
            latestBefore = { event, end };
          }
        }
        for (const event of afterForOrder) {
          const start = eventStartMs(event);
          if (start === undefined) {
            missingAfterStarts += 1;
            firstMissingAfter ??= event;
          } else if (earliestAfter === undefined || start < earliestAfter.start) {
            earliestAfter = { event, start };
          }
        }

        if (
          missingBeforeEnds > 0 ||
          missingAfterStarts > 0 ||
          latestBefore === undefined ||
          earliestAfter === undefined
        ) {
          return [
            failFinding(
              ruleId,
              `${subject} order ${beforeLabel} before ${afterLabel} could not establish all causal intervals.`,
              [firstMissingBefore, firstMissingAfter]
                .filter((event): event is PersistedInspectEvent => event !== undefined)
                .map((event) => eventEvidence(event)),
              expected,
              {
                code: bothTools
                  ? "tool.order.interval-unresolved"
                  : "step.order.interval-unresolved",
                missingBeforeEnds,
                missingAfterStarts,
              },
            ),
          ];
        }
        const tiedEnd = latestBefore.end;
        const tiedStart = earliestAfter.start;
        const tie =
          tiedEnd === tiedStart
            ? recordedTieOrder(
                context,
                beforeEvents.filter((event) => eventEndMs(event) === tiedEnd),
                afterForOrder.filter((event) => eventStartMs(event) === tiedStart),
              )
            : undefined;
        if (latestBefore.end > earliestAfter.start || (tie !== undefined && tie.inOrder !== true)) {
          const earliestAfterEvent = tie?.firstStartedAfter ?? earliestAfter.event;
          const unfinishedAfter =
            earliestAfterEvent.status === "running" ||
            afterRunning.some((event) => event.eventId === earliestAfterEvent.eventId);
          return [
            failFinding(
              ruleId,
              (bothTools
                ? `Every ${options.before.name} tool call must finish before any ${options.after.name} tool call starts.`
                : `Every ${beforeLabel} must finish before any ${afterLabel} starts.`) +
                tieMessage(tie, beforeLabel, afterLabel),
              [
                eventEvidence(tie?.lastFinishedBefore ?? latestBefore.event),
                eventEvidence(earliestAfterEvent),
              ],
              expected,
              {
                latestBeforeEndedAt: new Date(latestBefore.end).toISOString(),
                earliestAfterStartedAt: new Date(earliestAfter.start).toISOString(),
                ...(tie !== undefined ? { resolvedBy: tieResolution(tie) } : {}),
                ...(unfinishedAfter ? { unfinishedAfter: true } : {}),
              },
            ),
          ];
        }
        return [];
      }

      if (
        beforeEnd !== undefined &&
        afterStart !== undefined &&
        beforeEnd > afterStart
      ) {
        return [
          {
            ruleId,
            severity: "warning",
            status: "warning",
            message:
              `${subject} order ${beforeLabel} before ${afterLabel} satisfied start/encounter order, ` +
              `but intervals overlap so causal completion before the next ${bothTools ? "tool" : "step"} was not established.`,
            expected: {
              ...endpointExpected,
              mode: "first-occurrence",
            },
            actual: {
              code: bothTools ? "tool.order.overlap" : "step.order.overlap",
              beforeEndedAt: beforeEvent.endedAt,
              afterStartedAt: afterEvent.startedAt ?? afterEvent.timestamp,
            },
            evidence: [eventEvidence(beforeEvent), eventEvidence(afterEvent)],
          },
        ];
      }

      return [];
    },
  };
}

/**
 * Create the experimental built-in tool ordering rule.
 *
 * Low-level default: first-occurrence start/encounter order among finished
 * tool events. Missing endpoints yield no finding (compositional). TraceContract
 * `requiredOrder` additionally requires presence of listed tools.
 *
 * When order passes by encounter order but intervals overlap, emits a
 * non-failing `tool.order.overlap` warning (not causal happens-before).
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createToolOrderingRule(options: ToolOrderingRuleOptions): TraceCheckRule {
  return createStepOrderingRule({
    before: { kind: "TOOL", name: options.before },
    after: { kind: "TOOL", name: options.after },
    ...(options.id !== undefined ? { id: options.id } : {}),
    ...(options.mode !== undefined ? { mode: options.mode } : {}),
    requireEndpoints: false,
  });
}

/**
 * Create the experimental built-in tool failure/retry rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createToolFailureRule(options: ToolFailureRuleOptions): TraceCheckRule {
  return {
    id: "tool.failures",
    category: "tool",
    defaultSeverity: "error",
    evaluate(context) {
      const tools = finishedEvents(context, "TOOL");
      const failures = tools.filter((event) => event.status === "error");
      const retries = tools
        .map((event) => ({ event, count: retryCount(event) }))
        .filter((item): item is { event: PersistedInspectEvent; count: number } => item.count !== undefined);
      const findings: TraceCheckFinding[] = [];

      if (options.maxFailures !== undefined && failures.length > options.maxFailures) {
        findings.push(
          failFinding(
            "tool.failures",
            `Tool failure count ${failures.length} exceeded ${options.maxFailures}.`,
            failures.map((event) => eventEvidence(event)),
            { maxFailures: options.maxFailures },
            failures.length,
          ),
        );
      }

      if (options.maxRetries !== undefined) {
        const excessiveRetries = retries.filter((item) => item.count > options.maxRetries!);
        if (excessiveRetries.length > 0) {
          findings.push(
            failFinding(
              "tool.failures",
              `Tool retry count exceeded ${options.maxRetries}.`,
              excessiveRetries.map((item) => eventEvidence(item.event, "attributes.retryCount")),
              { maxRetries: options.maxRetries },
              excessiveRetries.map((item) => ({ tool: toolName(item.event), retries: item.count })),
            ),
          );
        }
      }

      return findings;
    },
  };
}

type LlmTokenBudgetKey = "input" | "output" | "total" | "cached";

/**
 * Measured value for a budget key on one LLM call.
 * `total` may be synthesized from finite `input`+`output` only — never invents
 * a missing component. `cached` is optional: absent means unmeasured (caller
 * treats as 0 for the limit comparison, not as a missing-usage failure).
 */
function measuredTokenCount(
  usage: PersistedInspectEvent["tokenUsage"],
  key: LlmTokenBudgetKey,
): number | undefined {
  if (!usage) return undefined;
  const direct = usage[key];
  if (typeof direct === "number" && Number.isFinite(direct)) return direct;
  if (key === "total") {
    const input = usage.input;
    const output = usage.output;
    if (
      typeof input === "number" &&
      Number.isFinite(input) &&
      typeof output === "number" &&
      Number.isFinite(output)
    ) {
      return input + output;
    }
  }
  return undefined;
}

/**
 * Create the experimental built-in LLM usage rule.
 *
 * Token budgets are **per-key**: enabling `maxTotalTokens` / `maxInputTokens` /
 * `maxOutputTokens` requires a measured value for that key on every finished
 * LLM call (including `status: "error"`). `maxCachedTokens` treats absent
 * `cached` as optional (counts as 0). Partial usage such as `{ cached: 5 }` or
 * `{ reasoning: 5 }` alone does not clear other budgets. Missing measurement
 * fails as unverifiable (distinct from exceeded). When the reader discarded
 * malformed or invalid rows (`invalid_persisted_event_rows` and related codes),
 * configured input/output/total budgets also fail as unverifiable.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createLlmUsageRule(options: LlmUsageRuleOptions): TraceCheckRule {
  return {
    id: "llm.usage",
    category: "llm",
    defaultSeverity: "error",
    evaluate(context) {
      const llms = finishedEvents(context, "LLM");
      const findings: TraceCheckFinding[] = [];
      // An empty allowlist means "no restriction", not "reject everything".
      // Callers (CLI --max-total-tokens with no --allowed-model, config, or
      // contract) may pass [], and an empty array is truthy, so guard on length.
      const allowedModels = options.allowedModels?.length ? new Set(options.allowedModels) : undefined;
      const allowedProviders = options.allowedProviders?.length ? new Set(options.allowedProviders) : undefined;
      const finishReasons = options.finishReasons?.length ? new Set(options.finishReasons) : undefined;

      if (options.maxCalls !== undefined && llms.length > options.maxCalls) {
        findings.push(
          failFinding(
            "llm.usage",
            `LLM call count ${llms.length} exceeded ${options.maxCalls}.`,
            llms.map((event) => eventEvidence(event)),
            { maxCalls: options.maxCalls },
            llms.length,
          ),
        );
      }

      for (const event of llms) {
        const model = llmModel(event);
        const provider = llmProvider(event);
        const finishReason = llmFinishReason(event);
        if (allowedModels && (!model || !allowedModels.has(model))) {
          findings.push(
            failFinding("llm.usage", `LLM model ${model ?? "unknown"} is not allowed.`, [eventEvidence(event, "attributes.model")], [...allowedModels].sort(), model ?? "unknown"),
          );
        }
        if (allowedProviders && (!provider || !allowedProviders.has(provider))) {
          findings.push(
            failFinding("llm.usage", `LLM provider ${provider ?? "unknown"} is not allowed.`, [eventEvidence(event, "attributes.provider")], [...allowedProviders].sort(), provider ?? "unknown"),
          );
        }
        if (finishReasons && (!finishReason || !finishReasons.has(finishReason))) {
          findings.push(
            failFinding("llm.usage", `LLM finish reason ${finishReason ?? "unknown"} is not allowed.`, [eventEvidence(event, "attributes.finishReason")], [...finishReasons].sort(), finishReason ?? "unknown"),
          );
        }
      }

      const tokenLimits = [
        ["input", options.maxInputTokens],
        ["output", options.maxOutputTokens],
        ["total", options.maxTotalTokens],
        ["cached", options.maxCachedTokens],
      ] as const;

      // Required measurement keys (cached is optional — see maxCachedTokens docs).
      const requiredKeys = tokenLimits
        .filter(([key, limit]) => limit !== undefined && key !== "cached")
        .map(([key]) => key);

      // N1: when a strict token budget is configured and the reader discarded
      // malformed/invalid rows, remaining totals are incomplete evidence.
      const discardedEvidence = context.readerWarnings.some(isTraceEvidenceDiscardWarning);
      if (discardedEvidence && requiredKeys.length > 0) {
        for (const key of requiredKeys) {
          findings.push(
            failFinding(
              "llm.usage",
              `Unverifiable ${key} token budget: malformed or invalid trace evidence was discarded while reading, so the ${key} token limit cannot be verified.`,
              [],
              `complete measurable ${key} token evidence with no discarded rows`,
              {
                reason: "unverifiable",
                budget: key,
                discardedEvidence: true,
                calls: llms.length,
              },
            ),
          );
        }
      }

      for (const key of requiredKeys) {
        const missing = llms.filter((event) => measuredTokenCount(event.tokenUsage, key) === undefined);
        if (missing.length === 0) continue;
        const erroredMissing = missing.filter((event) => event.status === "error");
        const otherMissing = missing.filter((event) => event.status !== "error");
        if (erroredMissing.length > 0) {
          findings.push(
            failFinding(
              "llm.usage",
              `Unverifiable ${key} token budget: ${erroredMissing.length} of ${llms.length} LLM call(s) ended in error without measurable ${key} usage.`,
              erroredMissing.map((event) => eventEvidence(event, `tokenUsage.${key}`)),
              `measurable ${key} token usage on every finished LLM call`,
              {
                reason: "unverifiable",
                budget: key,
                callsWithoutUsage: erroredMissing.length,
                calls: llms.length,
              },
            ),
          );
        }
        if (otherMissing.length > 0) {
          findings.push(
            failFinding(
              "llm.usage",
              `No measurable ${key} token usage was read for ${otherMissing.length} of ${llms.length} LLM call(s), so the ${key} token limit cannot be verified.`,
              otherMissing.map((event) => eventEvidence(event, `tokenUsage.${key}`)),
              `measurable ${key} token usage on every finished LLM call`,
              {
                reason: "unverifiable",
                budget: key,
                callsWithoutUsage: otherMissing.length,
                calls: llms.length,
              },
            ),
          );
        }
      }

      const tokenTotals = {
        input: 0,
        output: 0,
        total: 0,
        cached: 0,
      };
      for (const event of llms) {
        for (const key of ["input", "output", "total", "cached"] as const) {
          tokenTotals[key] += measuredTokenCount(event.tokenUsage, key) ?? 0;
        }
      }

      for (const [key, limit] of tokenLimits) {
        if (limit !== undefined && tokenTotals[key] > limit) {
          findings.push(
            failFinding(
              "llm.usage",
              `LLM ${key} token count ${tokenTotals[key]} exceeded ${limit}.`,
              llms.map((event) => eventEvidence(event, `tokenUsage.${key}`)),
              { [`max${key[0]!.toUpperCase()}${key.slice(1)}Tokens`]: limit },
              tokenTotals[key],
            ),
          );
        }
      }

      return findings;
    },
  };
}

/**
 * Create the experimental built-in structure incomplete rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createStructureIncompleteRule(
  options: StructureIncompleteRuleOptions = {},
): TraceCheckRule {
  return {
    id: "structure.incomplete",
    category: "structure",
    defaultSeverity: "error",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      if (!options.allowRunning) {
        const running = semanticEvents(context).filter((event) => event.status === "running");
        if (running.length > 0) {
          findings.push(
            failFinding(
              "structure.incomplete",
              incompleteRunningMessage("Trace contains incomplete running events", running),
              running.map((event) => eventEvidence(event, "status")),
              "no running events",
              {
                count: running.length,
                unfinished: running.map(describeRunningEvent),
              },
            ),
          );
        }
      }

      if (options.requireEndedAtForStarted) {
        const missingEndedAt = semanticEvents(context).filter(
          (event) =>
            event.startedAt !== undefined &&
            event.endedAt === undefined &&
            event.status !== "running",
        );
        if (missingEndedAt.length > 0) {
          findings.push(
            failFinding(
              "structure.incomplete",
              "Trace contains events with startedAt but no endedAt.",
              missingEndedAt.map((event) => eventEvidence(event, "endedAt")),
              "endedAt for started events",
              missingEndedAt.length,
            ),
          );
        }
      }

      return findings;
    },
  };
}

/**
 * Create the experimental built-in structure orphan rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createStructureOrphanRule(
  options: StructureOrphanRuleOptions = {},
): TraceCheckRule {
  const allowMarkedUnresolved = options.allowMarkedUnresolved ?? true;
  return {
    id: "structure.orphan",
    category: "structure",
    defaultSeverity: "error",
    evaluate(context) {
      const byId = eventMap(semanticEvents(context));
      const orphans = semanticEvents(context).filter((event) => {
        if (!event.parentId || byId.has(event.parentId)) return false;
        return !(allowMarkedUnresolved && parentMarkedUnresolved(event));
      });
      if (orphans.length === 0) return [];
      return [
        failFinding(
          "structure.orphan",
          "Trace contains events whose parentId is not present in the selected run.",
          orphans.map((event) => eventEvidence(event, "parentId")),
          "parentId resolves to an event in the selected run",
          orphans.length,
        ),
      ];
    },
  };
}

/**
 * Create the experimental built-in structure cycle rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createStructureCycleRule(): TraceCheckRule {
  return {
    id: "structure.cycle",
    category: "structure",
    defaultSeverity: "error",
    evaluate(context) {
      const byId = eventMap(semanticEvents(context));
      const seenCycles = new Set<string>();
      const findings: TraceCheckFinding[] = [];

      for (const event of [...semanticEvents(context)].sort((a, b) => a.eventId.localeCompare(b.eventId))) {
        const path: PersistedInspectEvent[] = [];
        const seenAt = new Map<string, number>();
        let current: PersistedInspectEvent | undefined = event;

        while (current) {
          const existing = seenAt.get(current.eventId);
          if (existing !== undefined) {
            const cycle = path.slice(existing);
            const key = cycle.map((item) => item.eventId).sort().join("\0");
            if (!seenCycles.has(key)) {
              seenCycles.add(key);
              findings.push(
                failFinding(
                  "structure.cycle",
                  formatProgrammaticDiagnostic("AI_TRACE_RELATIONSHIP_CYCLE"),
                  cycle.map((item) => eventEvidence(item, "parentId")),
                  "acyclic parentId graph",
                  cycle.map((item) => item.eventId).sort(),
                ),
              );
            }
            break;
          }
          seenAt.set(current.eventId, path.length);
          path.push(current);
          current = current.parentId ? byId.get(current.parentId) : undefined;
        }
      }

      return findings;
    },
  };
}

/**
 * Create the experimental built-in structure relationship rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createStructureRelationshipRule(
  options: StructureRelationshipRuleOptions = {},
): TraceCheckRule {
  if (
    options.minConfidence !== undefined &&
    !isAttributionConfidence(options.minConfidence)
  ) {
    throw new TypeError(
      `createStructureRelationshipRule: minConfidence must be one of: ${ATTRIBUTION_CONFIDENCES.join(", ")}.`,
    );
  }
  const minConfidence = options.minConfidence;

  return {
    id: "structure.relationship",
    category: "structure",
    defaultSeverity: "error",
    evaluate(context) {
      const byId = eventMap(semanticEvents(context));
      const findings: TraceCheckFinding[] = [];

      for (const event of semanticEvents(context)) {
        if (minConfidence) {
          const eventRank =
            CONFIDENCE_RANK[event.confidence] ?? CONFIDENCE_RANK.unknown;
          const minRank = CONFIDENCE_RANK[minConfidence];
          if (eventRank < minRank) {
            findings.push(
              failFinding(
                "structure.relationship",
                `Event confidence ${event.confidence} is below ${minConfidence}.`,
                [eventEvidence(event, "confidence")],
                { minConfidence },
                event.confidence,
              ),
            );
          }
        }

        if (!event.parentId) continue;
        if (event.parentId === event.eventId) {
          findings.push(
            failFinding(
              "structure.relationship",
              "Event parentId points to itself.",
              [eventEvidence(event, "parentId")],
              "parentId references a distinct event",
              "self",
            ),
          );
          continue;
        }

        const parent = byId.get(event.parentId);
        if (!parent) continue;

        if (options.requireParentBeforeChild) {
          const parentTime = eventStartMs(parent);
          const childTime = eventStartMs(event);
          if (
            parentTime !== undefined &&
            childTime !== undefined &&
            parentTime > childTime
          ) {
            findings.push(
              failFinding(
                "structure.relationship",
                "Parent event starts after child event.",
                [eventEvidence(parent), eventEvidence(event, "parentId")],
                "parent start <= child start",
                { parentEventId: parent.eventId, childEventId: event.eventId },
              ),
            );
          }
        }

        if (options.requireTraceParentSpan && parent.trace?.spanId && event.trace) {
          const actual = event.trace.parentSpanId;
          if (actual !== parent.trace.spanId) {
            findings.push(
              failFinding(
                "structure.relationship",
                "Trace parentSpanId does not match parent spanId.",
                [eventEvidence(event, "trace.parentSpanId")],
                { parentSpanId: parent.trace.spanId },
                actual ?? "missing",
              ),
            );
          }
        }
      }

      return findings;
    },
  };
}

/**
 * Create the experimental built-in structure parallel-width rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createStructureParallelWidthRule(
  options: StructureParallelWidthRuleOptions,
): TraceCheckRule {
  return {
    id: "structure.parallelWidth",
    category: "structure",
    defaultSeverity: "error",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      const byId = eventMap(semanticEvents(context));

      if (options.maxChildren !== undefined) {
        for (const [parentId, children] of context.childrenByParentId.entries()) {
          if (children.length <= options.maxChildren) continue;
          const parent = byId.get(parentId);
          findings.push(
            failFinding(
              "structure.parallelWidth",
              `Parent ${parentId} has ${children.length} children, exceeding ${options.maxChildren}.`,
              [
                ...(parent ? [eventEvidence(parent)] : [{ runId: context.selectedRun?.runId, eventId: parentId }]),
                ...children.map((child) => ({
                  runId: child.event.runId,
                  eventId: child.event.eventId,
                  parentId: child.event.parentId,
                  kind: child.event.kind,
                  name: child.event.name,
                  status: child.event.status,
                })),
              ],
              { maxChildren: options.maxChildren },
              children.length,
            ),
          );
        }
      }

      if (options.maxConcurrent !== undefined) {
        const intervals = semanticEvents(context)
          .map((event) => ({ event, start: eventStartMs(event), end: eventEndMs(event) }))
          .filter(
            (item): item is { event: PersistedInspectEvent; start: number; end: number } =>
              item.start !== undefined && item.end !== undefined && item.end > item.start,
          );
        const points = intervals.flatMap((item) => [
          { time: item.start, delta: 1, event: item.event },
          { time: item.end, delta: -1, event: item.event },
        ]);
        points.sort((a, b) => {
          const byTime = a.time - b.time;
          if (byTime !== 0) return byTime;
          const byDelta = a.delta - b.delta;
          if (byDelta !== 0) return byDelta;
          return a.event.eventId.localeCompare(b.event.eventId);
        });

        const active = new Map<string, PersistedInspectEvent>();
        let maxActive: PersistedInspectEvent[] = [];
        for (const point of points) {
          if (point.delta > 0) {
            active.set(point.event.eventId, point.event);
            if (active.size > maxActive.length) {
              maxActive = [...active.values()].sort((a, b) => a.eventId.localeCompare(b.eventId));
            }
          } else {
            active.delete(point.event.eventId);
          }
        }

        if (maxActive.length > options.maxConcurrent) {
          findings.push(
            failFinding(
              "structure.parallelWidth",
              `Concurrent event width ${maxActive.length} exceeded ${options.maxConcurrent}.`,
              maxActive.map((event) => eventEvidence(event)),
              { maxConcurrent: options.maxConcurrent },
              maxActive.length,
            ),
          );
        }
      }

      return findings;
    },
  };
}

function createSignalRule(
  ruleId: "structure.retrieval" | "structure.guardrail" | "structure.decision",
  label: string,
  options: TraceSignalRuleOptions,
  selectEvents: (context: TraceCheckContext) => PersistedInspectEvent[],
  nameForEvent: (event: PersistedInspectEvent) => string,
): TraceCheckRule {
  return {
    id: ruleId,
    category: "structure",
    defaultSeverity: "error",
    evaluate(context) {
      const events = selectEvents(context);
      const names = events.map(nameForEvent);
      const nameSet = new Set(names);
      const findings: TraceCheckFinding[] = [];

      for (const required of sortedStrings(options.required)) {
        if (!nameSet.has(required)) {
          findings.push(
            failFinding(
              ruleId,
              `Required ${label} ${required} did not appear.`,
              runEvidence(context.selectedRun),
              required,
              names,
            ),
          );
        }
      }

      const forbidden = new Set(options.forbidden ?? []);
      // Empty allowlist means "no restriction", not "reject everything".
      const allowed = options.allowed?.length ? new Set(options.allowed) : undefined;
      for (const event of events) {
        const name = nameForEvent(event);
        if (forbidden.has(name)) {
          findings.push(
            failFinding(
              ruleId,
              `Forbidden ${label} ${name} appeared.`,
              [eventEvidence(event)],
              `${label} absent`,
              name,
            ),
          );
        }
        if (allowed && !allowed.has(name)) {
          findings.push(
            failFinding(
              ruleId,
              `${label[0]!.toUpperCase()}${label.slice(1)} ${name} is not in the allowed set.`,
              [eventEvidence(event)],
              [...allowed].sort(),
              name,
            ),
          );
        }
      }

      if (options.minCount !== undefined && events.length < options.minCount) {
        findings.push(
          failFinding(
            ruleId,
            `${label[0]!.toUpperCase()}${label.slice(1)} count ${events.length} was below minimum ${options.minCount}.`,
            runEvidence(context.selectedRun),
            { minCount: options.minCount },
            events.length,
          ),
        );
      }
      if (options.maxCount !== undefined && events.length > options.maxCount) {
        findings.push(
          failFinding(
            ruleId,
            `${label[0]!.toUpperCase()}${label.slice(1)} count ${events.length} exceeded maximum ${options.maxCount}.`,
            events.map((event) => eventEvidence(event)),
            { maxCount: options.maxCount },
            events.length,
          ),
        );
      }

      return findings;
    },
  };
}

/**
 * Create the experimental built-in retrieval signal rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createRetrievalRule(options: RetrievalRuleOptions): TraceCheckRule {
  return createSignalRule(
    "structure.retrieval",
    "retrieval",
    options,
    (context) => finishedEvents(context, "RETRIEVER"),
    (event) => signalName(event, ["retrievalName", "retrieverName", "retriever"], ["retriever:", "retrieval:"]),
  );
}

/**
 * Create the experimental built-in guardrail signal rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createGuardrailRule(options: GuardrailRuleOptions): TraceCheckRule {
  return createSignalRule(
    "structure.guardrail",
    "guardrail",
    options,
    guardrailEvents,
    (event) => signalName(event, ["guardrailName", "guardrail", "guardrailId"], ["guardrail:"]),
  );
}

/**
 * Create the experimental built-in decision signal rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createDecisionRule(options: DecisionRuleOptions): TraceCheckRule {
  return createSignalRule(
    "structure.decision",
    "decision",
    options,
    (context) => finishedEvents(context, "DECISION"),
    (event) => signalName(event, ["decisionName", "decision", "decisionId"], ["decision:"]),
  );
}

/**
 * Create the experimental built-in safety redaction rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createSafetyRedactionRule(
  options: SafetyRedactionRuleOptions = {},
): TraceCheckRule {
  const sensitiveKeys = options.sensitiveKeys ?? DEFAULT_SENSITIVE_KEYS;
  const markers = options.redactedMarkers ?? ["[REDACTED]", "[REDACTED:"];
  return {
    id: "safety.redaction",
    category: "safety",
    defaultSeverity: "error",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      for (const event of context.events) {
        for (const entry of eventValueEntries(event, { includeSummaries: true, includeError: true })) {
          if (!isSensitiveKey(entry.key ?? lastPathSegment(entry.path), sensitiveKeys)) continue;
          // Require a complete placeholder — substring markers beside residual
          // secret text (e.g. `[REDACTED]canary` or `[REDACTED]/canary`) fail.
          if (isFullyRedactedValue(entry.value, markers)) continue;
          findings.push(
            failFinding(
              "safety.redaction",
              `Sensitive-looking field at ${entry.path} is not redacted.`,
              [eventEvidence(event, entry.path)],
              "redaction marker",
              { path: entry.path, valueType: valueType(entry.value) },
              {
                category: "credential",
                confidence: "high",
                detector: "safety.redaction",
                action: "redact",
              },
            ),
          );
        }
      }
      return limitFindings(findings, options.maxFindings);
    },
  };
}

/**
 * Create the experimental built-in raw content path safety rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createSafetyRawContentRule(
  options: SafetyRawContentRuleOptions = {},
): TraceCheckRule {
  const forbiddenKeys = options.forbiddenKeys ?? DEFAULT_RAW_CONTENT_KEYS;
  const safePathPrefixes = options.safePathPrefixes ?? DEFAULT_SAFE_RAW_CONTENT_PATH_PREFIXES;
  const markers = options.redactedMarkers ?? ["[REDACTED]", "[REDACTED:"];
  return {
    id: "safety.rawPrompt",
    category: "safety",
    defaultSeverity: "error",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      for (const event of context.events) {
        for (const entry of eventValueEntries(event, { includeSummaries: options.includeSummaries })) {
          const key = entry.key ?? lastPathSegment(entry.path);
          if (!isRawContentPath(entry.path, key, forbiddenKeys, safePathPrefixes)) continue;
          // Fully scrubbed values are share-safe placeholders; key presence alone
          // must not fail after redact --profile share.
          if (isFullyRedactedValue(entry.value, markers)) continue;
          findings.push(
            failFinding(
              "safety.rawPrompt",
              `Raw content-like field ${entry.path} is present.`,
              [eventEvidence(event, entry.path)],
              "metadata-only trace fields",
              { path: entry.path, valueType: valueType(entry.value) },
              {
                category: "raw-content",
                confidence: "high",
                detector: "safety.rawPrompt",
                action: "redact-or-omit",
              },
            ),
          );
        }
      }
      return limitFindings(findings, options.maxFindings);
    },
  };
}

/**
 * Create the experimental built-in secret pattern safety rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createSafetySecretPatternRule(
  options: SafetySecretPatternRuleOptions = {},
): TraceCheckRule {
  const patterns = options.patterns ?? DEFAULT_SECRET_PATTERNS;
  const maxStringLength = options.maxStringLength ?? 4_096;
  return {
    id: "safety.secretPattern",
    category: "safety",
    defaultSeverity: "error",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      for (const event of context.events) {
        for (const entry of eventValueEntries(event, { includeSummaries: true, includeError: true })) {
          if (typeof entry.value !== "string") continue;
          const sample = entry.value.slice(0, maxStringLength);
          for (const pattern of patterns) {
            pattern.pattern.lastIndex = 0;
            if (!pattern.pattern.test(sample)) continue;
            pattern.pattern.lastIndex = 0;
            findings.push(
              failFinding(
                "safety.secretPattern",
                `Secret-like pattern ${pattern.id} matched at ${entry.path}.`,
                [eventEvidence(event, entry.path)],
                "no secret-like strings",
                { pattern: pattern.id, path: entry.path },
                {
                  category: "credential",
                  confidence: "high",
                  detector: pattern.id,
                  action: "redact",
                },
              ),
            );
            break;
          }
        }
      }
      return limitFindings(findings, options.maxFindings);
    },
  };
}

/**
 * Create the experimental built-in oversized attribute safety rule.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createSafetyOversizedAttributeRule(
  options: SafetyOversizedAttributeRuleOptions,
): TraceCheckRule {
  return {
    id: "safety.oversizedAttribute",
    category: "safety",
    defaultSeverity: "error",
    evaluate(context) {
      const findings: TraceCheckFinding[] = [];
      for (const event of context.events) {
        for (const entry of eventValueEntries(event, { includeSummaries: true, includeError: true })) {
          if (
            typeof entry.value === "string" &&
            options.maxStringLength !== undefined &&
            entry.value.length > options.maxStringLength
          ) {
            findings.push(
              failFinding(
                "safety.oversizedAttribute",
                `String at ${entry.path} exceeds ${options.maxStringLength} characters.`,
                [eventEvidence(event, entry.path)],
                { maxStringLength: options.maxStringLength },
                { path: entry.path, length: entry.value.length },
                {
                  category: "size",
                  confidence: "high",
                  detector: "safety.oversizedAttribute",
                  action: "truncate-or-omit",
                },
              ),
            );
          }

          if (
            Array.isArray(entry.value) &&
            options.maxArrayLength !== undefined &&
            entry.value.length > options.maxArrayLength
          ) {
            findings.push(
              failFinding(
                "safety.oversizedAttribute",
                `Array at ${entry.path} exceeds ${options.maxArrayLength} items.`,
                [eventEvidence(event, entry.path)],
                { maxArrayLength: options.maxArrayLength },
                { path: entry.path, length: entry.value.length },
                {
                  category: "size",
                  confidence: "high",
                  detector: "safety.oversizedAttribute",
                  action: "truncate-or-omit",
                },
              ),
            );
          }

          if (
            isRecord(entry.value) &&
            options.maxObjectKeys !== undefined &&
            Object.keys(entry.value).length > options.maxObjectKeys
          ) {
            findings.push(
              failFinding(
                "safety.oversizedAttribute",
                `Object at ${entry.path} exceeds ${options.maxObjectKeys} keys.`,
                [eventEvidence(event, entry.path)],
                { maxObjectKeys: options.maxObjectKeys },
                { path: entry.path, keys: Object.keys(entry.value).length },
                {
                  category: "size",
                  confidence: "high",
                  detector: "safety.oversizedAttribute",
                  action: "truncate-or-omit",
                },
              ),
            );
          }

          if (options.maxSerializedBytes !== undefined) {
            const bytes = serializedByteLength(entry.value);
            if (bytes !== undefined && bytes > options.maxSerializedBytes) {
              findings.push(
                failFinding(
                  "safety.oversizedAttribute",
                  `Value at ${entry.path} exceeds ${options.maxSerializedBytes} serialized bytes.`,
                  [eventEvidence(event, entry.path)],
                  { maxSerializedBytes: options.maxSerializedBytes },
                  { path: entry.path, bytes },
                  {
                    category: "size",
                    confidence: "high",
                    detector: "safety.oversizedAttribute",
                    action: "truncate-or-omit",
                  },
                ),
              );
            }
          }
        }
      }
      return limitFindings(findings, options.maxFindings);
    },
  };
}

/**
 * Create the experimental built-in baseline regression rule.
 *
 * The rule compares safe structural summaries from a normalized baseline
 * against the candidate context. It intentionally ignores raw prompt/output,
 * request/response body, header, and tool payload text.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function createBaselineRegressionRule(
  options: BaselineRegressionRuleOptions,
): TraceCheckRule {
  return {
    id: "baseline.regression",
    category: "baseline",
    defaultSeverity: "error",
    evaluate(context) {
      const baselineSelection = resolveSelectedRun(options.baseline, options.baselineRunId);
      if (baselineSelection.diagnostics.length > 0 || !baselineSelection.run) {
        return [
          failFinding(
            "baseline.regression",
            "Baseline run could not be selected.",
            runEvidence(context.selectedRun),
            "selectable baseline run",
            baselineSelection.diagnostics.map((item) => item.code),
          ),
        ];
      }

      const baselineFacts = buildFacts(options.baseline, baselineSelection.run);
      const baselineContext: TraceCheckContext = {
        ...baselineFacts,
        selectedRun: baselineSelection.run,
        sourceLabel: options.baseline.sourceLabel,
      };
      const findings: TraceCheckFinding[] = [];
      const durationToleranceMs = options.durationToleranceMs ?? 0;

      if (options.compareFormat && baselineContext.format !== context.format) {
        findings.push(
          baselineDiffFinding(
            "Trace format differs from baseline.",
            runEvidence(context.selectedRun),
            baselineContext.format,
            context.format,
          ),
        );
      }

      const baselineRunStatus = baselineContext.selectedRun?.status ?? "unknown";
      const candidateRunStatus = context.selectedRun?.status ?? "unknown";
      if (baselineRunStatus !== candidateRunStatus) {
        findings.push(
          baselineDiffFinding(
            "Run status differs from baseline.",
            runEvidence(context.selectedRun),
            baselineRunStatus,
            candidateRunStatus,
          ),
        );
      }

      const baselineDuration = baselineContext.selectedRun?.durationMs;
      const candidateDuration = context.selectedRun?.durationMs;
      if (
        baselineDuration !== undefined &&
        candidateDuration !== undefined &&
        Math.abs(candidateDuration - baselineDuration) > durationToleranceMs
      ) {
        findings.push(
          baselineDiffFinding(
            "Run duration differs from baseline beyond tolerance.",
            runEvidence(context.selectedRun),
            { durationMs: baselineDuration, toleranceMs: durationToleranceMs },
            candidateDuration,
          ),
        );
      }

      const comparisons = [
        {
          label: "Tree shape",
          path: "tree",
          expected: treeShape(baselineContext.rootNodes),
          actual: treeShape(context.rootNodes),
          evidence: runEvidence(context.selectedRun),
        },
        {
          label: "Event statuses",
          path: "status",
          expected: statusShape(baselineContext),
          actual: statusShape(context),
          evidence: runEvidence(context.selectedRun),
        },
        {
          label: "Tool usage",
          path: "tool",
          expected: toolShape(baselineContext),
          actual: toolShape(context),
          evidence: firstEvidenceForKind(context, "TOOL", "tool"),
        },
        {
          label: "LLM usage",
          path: "llm",
          expected: llmShape(baselineContext),
          actual: llmShape(context),
          evidence: firstEvidenceForKind(context, "LLM", "llm"),
        },
        {
          label: "Error profile",
          path: "error",
          expected: errorShape(baselineContext),
          actual: errorShape(context),
          evidence: firstEvidenceForKind(context, "ERROR", "error"),
        },
        {
          label: "Retrieval signals",
          path: "retrieval",
          expected: retrievalShape(baselineContext),
          actual: retrievalShape(context),
          evidence: firstEvidenceForKind(context, "RETRIEVER", "retrieval"),
        },
        {
          label: "Guardrail signals",
          path: "guardrail",
          expected: guardrailShape(baselineContext),
          actual: guardrailShape(context),
          evidence: guardrailEvents(context)[0]
            ? [eventEvidence(guardrailEvents(context)[0]!, "guardrail")]
            : runEvidence(context.selectedRun),
        },
      ];

      for (const comparison of comparisons) {
        if (JSON.stringify(comparison.expected) === JSON.stringify(comparison.actual)) {
          continue;
        }
        findings.push(
          baselineDiffFinding(
            `${comparison.label} differs from baseline.`,
            comparison.evidence.length > 0
              ? comparison.evidence
              : [{ runId: context.selectedRun?.runId, path: comparison.path }],
            comparison.expected,
            comparison.actual,
          ),
        );
      }

      return findings;
    },
  };
}

/**
 * Experimental rule for observed real-world outcomes (v4.4+).
 */
export interface ObservedOutcomeRuleOptions {
  failOn?: readonly ObservedOutcomeStatus[];
  /**
   * When true, fail if the trace contains zero observed outcomes.
   * Default false preserves low-level programmatic compatibility.
   * CLI `--fail-on-observation` sets this to true.
   */
  requireAny?: boolean;
}

export function createObservedOutcomeRule(
  options: ObservedOutcomeRuleOptions = {},
): TraceCheckRule {
  const failOn = options.failOn ?? (["failed"] as const);
  const requireAny = options.requireAny === true;
  return {
    id: "outcome.status",
    category: "run",
    defaultSeverity: "error",
    evaluate(context) {
      const outcomes = extractOutcomesFromPersistedEvents(context.events);
      if (requireAny && outcomes.length === 0) {
        return [
          failFinding(
            "outcome.status",
            "Expected at least one observed outcome.",
            runEvidence(context.selectedRun),
            { requireAny: true, expected: "at least one observed outcome" },
            { code: "outcome.missing", actual: 0 },
          ),
        ];
      }
      const matching = outcomesMatchingStatus(outcomes, failOn);
      if (matching.length === 0) return [];
      return [
        failFinding(
          "outcome.status",
          `Observed outcome count ${matching.length} matched [${failOn.join(", ")}].`,
          matching.map((outcome) => ({
            runId: outcome.runId,
            eventId: outcome.outcomeId,
            ...(outcome.parentId !== undefined ? { parentId: outcome.parentId } : {}),
            kind: "OUTCOME",
            name: outcome.name,
            status: outcome.status,
            path: `outcome.${outcome.name}`,
          })),
          { failOn },
          matching.map((outcome) => ({
            name: outcome.name,
            status: outcome.status,
            expectation: outcome.expectation,
          })),
        ),
      ];
    },
  };
}

/**
 * Run experimental deterministic trace checks against normalized reader output.
 *
 * The engine is local-only and pure: it does not discover config files, read
 * trace files, call providers, perform network I/O, or mutate input objects.
 *
 * @experimental  Available through `agent-inspect/checks`. Additive changes may ship in minor releases; breaking changes require a future major.
 */
export function runTraceChecks(
  input: TraceCheckInput,
  options: RunTraceChecksOptions = {},
): TraceCheckResult {
  const selected = resolveSelectedRun(input, options.runId);
  if (selected.diagnostics.length > 0) {
    return errorResult(input, selected.diagnostics, selected.run);
  }

  const rules = selectRules(options.rules ?? [], options.select);
  if (rules.diagnostics.length > 0) {
    return errorResult(input, rules.diagnostics, selected.run);
  }

  if (rules.rules.length === 0) {
    return errorResult(
      input,
      [
        diagnostic(
          "AI_CHECK_NO_RULES_EVALUATED",
          "No trace check rules were evaluated. Configure at least one rule, contract, or CLI check option.",
        ),
      ],
      selected.run,
    );
  }

  const facts = buildFacts(input, selected.run);
  const context: TraceCheckContext = {
    ...facts,
    ...(selected.run ? { selectedRun: selected.run } : {}),
    ...(input.sourceLabel ? { sourceLabel: input.sourceLabel } : {}),
  };
  const diagnostics: TraceCheckDiagnostic[] = [];
  const findings: TraceCheckFinding[] = [];
  const ruleExecutions: TraceCheckRuleExecution[] = [];

  for (const rule of rules.rules) {
    try {
      const ruleFindings = rule.evaluate(context).map((finding) => normalizeFinding(rule, finding));
      findings.push(...ruleFindings);
      ruleExecutions.push({
        ruleId: rule.id,
        category: rule.category,
        status: classifyRuleExecution(ruleFindings, false),
        findingCount: ruleFindings.length,
        ...(selected.run ? { runId: selected.run.runId } : {}),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diagnostics.push(
        diagnostic("AI_CHECK_INTERNAL_ERROR", `Rule ${rule.id} failed: ${message}`, rule.id),
      );
      ruleExecutions.push({
        ruleId: rule.id,
        category: rule.category,
        status: "error",
        findingCount: 0,
        ...(selected.run ? { runId: selected.run.runId } : {}),
      });
    }
  }

  if (diagnostics.length > 0) {
    return errorResult(input, diagnostics, selected.run, ruleExecutions);
  }

  const eventById = new Map(input.read.events.map((event) => [event.eventId, event] as const));
  const sortedFindings = findings.sort(compareFindings(eventById));
  const summary = summarize(sortedFindings, diagnostics, ruleExecutions);
  const status: TraceCheckStatus = summary.failed > 0 ? "fail" : "pass";

  return {
    ok: status === "pass",
    status,
    format: input.read.format,
    ...(selected.run ? { runId: selected.run.runId } : {}),
    summary,
    findings: sortedFindings,
    diagnostics,
    ruleExecutions,
  };
}

export {
  defineTraceContract,
  evaluateTraceContract,
  evaluateTraceContractRead,
  explainTraceContract,
  lintTraceContract,
  resolveTraceContractScope,
  workflowMetadataForRun,
  evaluateToolArgumentValue,
  extractToolArgumentPayload,
  resolveJsonPointer,
  type TraceContract,
  type TraceContractAlternativeBranch,
  type TraceContractAlternatives,
  type TraceContractBody,
  type TraceContractControlRules,
  type TraceContractInput,
  type TraceContractLintDiagnostic,
  type TraceContractLlmRules,
  type TraceContractObservationProvenance,
  type TraceContractObservationRules,
  type TraceContractRetryRules,
  type TraceContractRecoveryOperation,
  type TraceContractRecoveryRetryableErrors,
  type TraceContractRecoverySuccessfulResultDependency,
  type RecoverySameArgumentsMode,
  type RecoverySideEffectClass,
  type TraceContractRunRules,
  type TraceContractScope,
  type TraceContractStepKind,
  type TraceContractStepOrderRelation,
  type TraceContractStepRef,
  type TraceContractStepRules,
  type TraceContractPrerequisiteRule,
  type TraceContractPrerequisiteSelector,
  type TraceContractOptions,
  type TraceContractToolRules,
  type ControlStage,
  type ToolArgumentCheck,
  type ToolArgumentOccurrence,
  type ToolArgumentOperator,
} from "./contract.js";
export {
  isTraceContractValidationError,
  parseTraceContractDeclaration,
  traceContractHasEffect,
  validateTraceContractDeclaration,
  TraceContractValidationError,
} from "./contract-validate.js";
export type {
  TraceContractValidationCode,
  TraceContractValidationIssue,
  TraceContractValidationResult,
} from "./contract-validate.js";
export {
  TRACE_CONTRACT_DECISION_SCHEMA_VERSION,
  compareTraceContractModes,
  decideTraceContract,
  evaluateTraceContractDecision,
  formatTraceContractDecisionReport,
} from "./contract-decision.js";
export type {
  DecideTraceContractInput,
  EvaluateTraceContractDecisionOptions,
  TraceContractDecision,
  TraceContractDecisionBinding,
  TraceContractDecisionMode,
  TraceContractDecisionStatus,
  TraceContractModeComparison,
} from "./contract-decision.js";

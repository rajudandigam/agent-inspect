import type { TraceCheckInput, TraceCheckResult } from "./index.js";
import { redactHighConfidenceCredentialsInString } from "../safety/credential-value-patterns.js";
import {
  defineTraceContract,
  evaluateTraceContract,
  type TraceContract,
  type TraceContractInput,
  type TraceContractOptions,
} from "./contract.js";
import {
  validateTraceContractDeclaration,
  type TraceContractValidationIssue,
} from "./contract-validate.js";

/**
 * Decision schema is independent of the persisted trace schema.
 *
 * @experimental Additive in 6.32.
 */
export const TRACE_CONTRACT_DECISION_SCHEMA_VERSION = "1.0" as const;

export type TraceContractDecisionStatus =
  | "satisfied"
  | "violated"
  | "insufficient_evidence"
  | "invalid_policy"
  | "unreadable_input"
  | "not_evaluated";

export type TraceContractDecisionMode = "legacy" | "strict";

export interface TraceContractDecisionBinding {
  runId?: string;
  policyRevision?: string;
  fixtureRevision?: string;
}

export interface TraceContractDecision {
  schemaVersion: typeof TRACE_CONTRACT_DECISION_SCHEMA_VERSION;
  status: TraceContractDecisionStatus;
  mode: TraceContractDecisionMode;
  policyRevision?: string;
  fixtureRevision?: string;
  runId?: string;
  turnId?: string;
  attemptedActionId?: string;
  sourceEventIds: string[];
  activeRuleIds: string[];
  selectors: string[];
  requiredFields: string[];
  selectionCount: number;
  coverage: "complete" | "partial" | "unknown";
  missingFields: string[];
  firstMismatch?: {
    ruleId: string;
    reasonCode: string;
    message: string;
    path?: string;
  };
  remediation?: string;
  /**
   * Per-action results for the opt-in prerequisite rule.
   *
   * @experimental Additive in 6.34.
   */
  prerequisiteFindings?: Array<{
    actionEventId?: string;
    decision: "satisfied" | "violated" | "insufficient_evidence";
    reasonCode: string;
    message: string;
  }>;
  execution: { status: "pass" | "fail" | "error" | "not_evaluated" };
  policy: {
    status: "valid" | "invalid" | "omitted" | "empty";
    invalidPath?: string;
  };
  observedEffect: {
    status: "unassessed" | "observed" | "denied" | "unknown";
  };
  sharing: { status: "not_evaluated" };
  integrity: { status: "not_evaluated" };
}

export interface DecideTraceContractInput {
  contract?: TraceContractInput | TraceContract;
  result?: TraceCheckResult;
  input?: TraceCheckInput;
  mode?: TraceContractDecisionMode;
  binding?: TraceContractDecisionBinding;
  expectedBinding?: TraceContractDecisionBinding;
  turnId?: string;
  attemptedActionId?: string;
  coverage?: TraceContractDecision["coverage"];
}

function redactText(value: string): string {
  return redactHighConfidenceCredentialsInString(value);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter((item) => item.trim() !== ""))];
}

function activeRuleIds(result: TraceCheckResult | undefined): string[] {
  return unique((result?.ruleExecutions ?? []).map((item) => item.ruleId));
}

function sourceEventIds(result: TraceCheckResult | undefined): string[] {
  const ids: string[] = [];
  for (const finding of result?.findings ?? []) {
    for (const evidence of finding.evidence) {
      if (evidence.eventId) ids.push(evidence.eventId);
    }
  }
  return unique(ids);
}

function selectorsOf(contract: TraceContractInput | undefined): string[] {
  if (contract?.scope === undefined) return [];
  return unique(
    Object.entries(contract.scope)
      .filter(([, value]) => typeof value === "string" && value.trim() !== "")
      .map(([key]) => key),
  );
}

function requiredFieldsOf(contract: TraceContractInput | undefined): string[] {
  if (contract === undefined) return [];
  return unique([
    ...(contract.tools?.required ?? []),
    ...(contract.tools?.requiredTools ?? []),
    ...(contract.observations?.required ?? []),
  ]);
}

function firstFinding(result: TraceCheckResult | undefined) {
  return result?.findings.find((finding) => finding.status === "fail");
}

function bindingMismatch(
  actual: TraceContractDecisionBinding | undefined,
  expected: TraceContractDecisionBinding | undefined,
): boolean {
  if (expected === undefined) return false;
  if (expected.runId !== undefined && expected.runId !== actual?.runId) return true;
  if (
    expected.policyRevision !== undefined &&
    expected.policyRevision !== actual?.policyRevision
  ) {
    return true;
  }
  if (
    expected.fixtureRevision !== undefined &&
    expected.fixtureRevision !== actual?.fixtureRevision
  ) {
    return true;
  }
  return false;
}

function emptyDecision(
  status: TraceContractDecisionStatus,
  mode: TraceContractDecisionMode,
  extras: Partial<TraceContractDecision> = {},
): TraceContractDecision {
  return {
    schemaVersion: TRACE_CONTRACT_DECISION_SCHEMA_VERSION,
    status,
    mode,
    sourceEventIds: [],
    activeRuleIds: [],
    selectors: [],
    requiredFields: [],
    selectionCount: 0,
    coverage: "unknown",
    missingFields: [],
    execution: { status: "not_evaluated" },
    policy: { status: "omitted" },
    observedEffect: { status: "unassessed" },
    sharing: { status: "not_evaluated" },
    integrity: { status: "not_evaluated" },
    ...extras,
  };
}

/**
 * Normalize a TraceContract evaluation into a versioned decision object.
 *
 * A finished run does not imply complete coverage. Sharing and integrity stay
 * `not_evaluated` unless a later evidence check binds them.
 *
 * @experimental Additive in 6.32.
 */
export function decideTraceContract(
  input: DecideTraceContractInput,
): TraceContractDecision {
  const mode = input.mode ?? "strict";
  const binding = {
    ...(input.binding ?? {}),
    ...(input.result?.runId !== undefined ? { runId: input.result.runId } : {}),
  };
  if (bindingMismatch(binding, input.expectedBinding)) {
    return emptyDecision("not_evaluated", mode, {
      ...(binding.runId !== undefined ? { runId: binding.runId } : {}),
      ...(binding.policyRevision !== undefined
        ? { policyRevision: binding.policyRevision }
        : {}),
      ...(binding.fixtureRevision !== undefined
        ? { fixtureRevision: binding.fixtureRevision }
        : {}),
      remediation:
        "Recompute the decision against the exact run, policy revision, and fixture revision.",
    });
  }

  if (input.contract === undefined) {
    return emptyDecision("not_evaluated", mode, {
      policy: { status: "omitted" },
      remediation: "Declare a TraceContract before requesting a policy decision.",
    });
  }

  if (mode === "strict") {
    const validated = validateTraceContractDeclaration(input.contract);
    if (!validated.ok) {
      const issue = validated.issues[0]!;
      return invalidPolicyDecision(mode, issue, binding);
    }
    if (!validated.hasEffect) {
      return emptyDecision("invalid_policy", mode, {
        policy: { status: "empty" },
        firstMismatch: {
          ruleId: "contract.policy",
          reasonCode: "empty_policy",
          message: "TraceContract declaration has no effective rules.",
          path: "contract",
        },
        remediation: "Declare at least one evaluable rule or omit the policy for report-only use.",
      });
    }
  }

  const result = input.result;
  if (result === undefined) {
    return emptyDecision("not_evaluated", mode, {
      policy: { status: "valid" },
      remediation: "Evaluate the contract against a saved trace before deciding.",
    });
  }

  if (result.status === "error") {
    const diagnostic = result.diagnostics[0];
    const unreadable = diagnostic?.code === "AI_CHECK_TRACE_UNREADABLE";
    return emptyDecision(unreadable ? "unreadable_input" : "invalid_policy", mode, {
      ...(result.runId !== undefined ? { runId: result.runId } : {}),
      policy: {
        status: unreadable ? "valid" : "invalid",
        ...(diagnostic?.message !== undefined
          ? { invalidPath: diagnostic.message.split(":")[0] }
          : {}),
      },
      execution: { status: "error" },
      firstMismatch: {
        ruleId: diagnostic?.code ?? "contract.input",
        reasonCode: diagnostic?.code ?? "invalid_input",
        message: redactText(diagnostic?.message ?? "Contract evaluation did not start."),
      },
      remediation: unreadable
        ? "Repair the local trace input. Do not treat an I/O error as a policy violation."
        : "Fix the declared policy before evaluation.",
    });
  }

  const prerequisiteFindings = result.findings.filter(
    (finding) => finding.prerequisite !== undefined,
  );
  if (prerequisiteFindings.length > 0 && input.input !== undefined) {
    const trace = input.input.read;
    const runIds = new Set([
      ...trace.runs.map((run) => run.runId),
      ...trace.events.map((event) => event.runId),
    ]);
    const eventKeys = new Set(
      trace.events.map((event) => JSON.stringify([event.runId, event.eventId])),
    );
    const mismatched =
      (result.runId !== undefined && !runIds.has(result.runId)) ||
      prerequisiteFindings.some((finding) =>
        finding.evidence.some(
          (evidence) =>
            (evidence.runId !== undefined && !runIds.has(evidence.runId)) ||
            (evidence.eventId !== undefined &&
              !eventKeys.has(JSON.stringify([evidence.runId, evidence.eventId]))),
        ),
      );
    if (mismatched) {
      return emptyDecision("not_evaluated", mode, {
        ...(binding.runId !== undefined ? { runId: binding.runId } : {}),
        remediation:
          "Recompute the decision against the exact run, policy revision, and fixture revision.",
      });
    }
  }

  let fail = firstFinding(result);
  const missingRequired = result.findings.filter(
    (finding) =>
      finding.status === "fail" &&
      (finding.ruleId === "contract.observation.required" ||
        finding.ruleId === "tool.usage" ||
        finding.ruleId.includes("required")),
  );
  const unknownOutcome = result.findings.some(
    (finding) =>
      finding.status === "fail" &&
      finding.ruleId === "outcome.status" &&
      /unknown|skipped/.test(JSON.stringify(finding.actual ?? "")),
  );

  let status: TraceContractDecisionStatus = "satisfied";
  if (fail !== undefined && unknownOutcome && missingRequired.length === 0) {
    status = "insufficient_evidence";
  } else if (fail !== undefined) {
    status = "violated";
  }

  if (prerequisiteFindings.length > 0) {
    const failures = result.findings.filter((finding) => finding.status === "fail");
    const proven = failures.find((finding) => {
      if (finding.prerequisite !== undefined) {
        return finding.prerequisite.decision === "violated";
      }
      // The aggregate alternative failure only summarizes its branch findings.
      if (finding.ruleId === "contract.alternatives.none-satisfied") return false;
      return !(
        finding.ruleId === "outcome.status" &&
        /unknown|skipped/.test(JSON.stringify(finding.actual ?? ""))
      );
    });
    if (failures.length > 0) {
      if (proven !== undefined) {
        status = "violated";
        fail = proven;
      } else {
        status = "insufficient_evidence";
        fail = failures.find((finding) => finding.prerequisite !== undefined) ?? failures[0];
      }
    }
  }
  const prerequisiteCoverage = prerequisiteFindings[0]?.prerequisite?.coverage;
  const derivedCoverage =
    prerequisiteCoverage !== undefined &&
    prerequisiteFindings.every(
      (finding) => finding.prerequisite?.coverage === prerequisiteCoverage,
    )
      ? prerequisiteCoverage
      : prerequisiteFindings.length > 0
        ? "partial"
        : "unknown";

  const observedFailed = result.findings.some(
    (finding) => finding.ruleId === "outcome.status" && finding.status === "fail",
  );

  return {
    schemaVersion: TRACE_CONTRACT_DECISION_SCHEMA_VERSION,
    status,
    mode,
    ...(binding.policyRevision !== undefined ? { policyRevision: binding.policyRevision } : {}),
    ...(binding.fixtureRevision !== undefined
      ? { fixtureRevision: binding.fixtureRevision }
      : {}),
    ...(result.runId !== undefined ? { runId: result.runId } : {}),
    ...(input.turnId !== undefined ? { turnId: input.turnId } : {}),
    ...(input.attemptedActionId !== undefined
      ? { attemptedActionId: input.attemptedActionId }
      : {}),
    sourceEventIds: sourceEventIds(result),
    activeRuleIds: activeRuleIds(result),
    selectors: selectorsOf(input.contract),
    requiredFields: requiredFieldsOf(input.contract),
    selectionCount: result.summary.rulesEvaluated,
    coverage: input.coverage ?? derivedCoverage,
    missingFields: unique([
      ...missingRequired.flatMap((finding) =>
        Array.isArray(finding.expected) ? finding.expected.map(String) : [],
      ),
      ...prerequisiteFindings.flatMap((finding) => {
        const path = finding.evidence[0]?.path;
        return finding.prerequisite?.decision === "insufficient_evidence" && path !== undefined
          ? [path]
          : [];
      }),
    ]),
    ...(prerequisiteFindings.length > 0
      ? {
          prerequisiteFindings: prerequisiteFindings.map((finding) => ({
            ...(finding.evidence[0]?.eventId !== undefined
              ? { actionEventId: finding.evidence[0].eventId }
              : {}),
            decision: finding.prerequisite!.decision,
            reasonCode: finding.prerequisite!.reasonCode,
            message: redactText(finding.message),
          })),
        }
      : {}),
    ...(fail !== undefined
      ? {
          firstMismatch: {
            ruleId: fail.ruleId,
            reasonCode: fail.prerequisite?.reasonCode ?? fail.ruleId,
            message: redactText(fail.message),
            ...(fail.evidence[0]?.path !== undefined ? { path: fail.evidence[0].path } : {}),
          },
        }
      : {}),
    ...(fail !== undefined
      ? { remediation: "Inspect the first mismatch against the saved trace. Do not rerun the agent to explain this decision." }
      : {}),
    execution: { status: result.status },
    policy: { status: "valid" },
    observedEffect: {
      status: observedFailed ? "denied" : "unassessed",
    },
    sharing: { status: "not_evaluated" },
    integrity: { status: "not_evaluated" },
  };
}

function invalidPolicyDecision(
  mode: TraceContractDecisionMode,
  issue: TraceContractValidationIssue,
  binding: TraceContractDecisionBinding,
): TraceContractDecision {
  return emptyDecision("invalid_policy", mode, {
    ...(binding.policyRevision !== undefined ? { policyRevision: binding.policyRevision } : {}),
    ...(binding.fixtureRevision !== undefined
      ? { fixtureRevision: binding.fixtureRevision }
      : {}),
    policy: { status: "invalid", invalidPath: issue.path },
    firstMismatch: {
      ruleId: "contract.policy",
      reasonCode: issue.code,
      message: redactText(issue.message),
      path: issue.path,
    },
    remediation: `Fix ${issue.path} before evaluation.`,
  });
}

export interface EvaluateTraceContractDecisionOptions extends TraceContractOptions {
  policyRevision?: string;
  fixtureRevision?: string;
  expectedBinding?: TraceContractDecisionBinding;
  coverage?: TraceContractDecision["coverage"];
}

/**
 * Evaluate a raw TraceContract declaration and return both the check result
 * and the versioned decision. Strict mode validates before evaluation.
 *
 * @experimental Additive in 6.32.
 */
export function evaluateTraceContractDecision(
  input: TraceCheckInput,
  contract: TraceContractInput,
  options: EvaluateTraceContractDecisionOptions = {},
): { result: TraceCheckResult; decision: TraceContractDecision } {
  const mode: TraceContractDecisionMode = options.strict !== false ? "strict" : "legacy";
  if (mode === "strict") {
    const decision = decideTraceContract({
      contract,
      mode,
      binding: {
        ...(options.runId !== undefined ? { runId: options.runId } : {}),
        ...(options.policyRevision !== undefined
          ? { policyRevision: options.policyRevision }
          : {}),
        ...(options.fixtureRevision !== undefined
          ? { fixtureRevision: options.fixtureRevision }
          : {}),
      },
      ...(options.expectedBinding !== undefined
        ? { expectedBinding: options.expectedBinding }
        : {}),
      ...(options.coverage !== undefined ? { coverage: options.coverage } : {}),
    });
    if (decision.status === "invalid_policy") {
      const result = evaluateTraceContract(input, defineTraceContract({}, { strict: false }), {
        ...options,
        strict: true,
      });
      return { result, decision };
    }
  }

  const defined = defineTraceContract(contract, { strict: mode === "strict" });
  const result = evaluateTraceContract(input, defined, options);
  const decision = decideTraceContract({
    contract,
    result,
    input,
    mode,
    binding: {
      ...(result.runId !== undefined ? { runId: result.runId } : {}),
      ...(options.policyRevision !== undefined
        ? { policyRevision: options.policyRevision }
        : {}),
      ...(options.fixtureRevision !== undefined
        ? { fixtureRevision: options.fixtureRevision }
        : {}),
    },
    ...(options.expectedBinding !== undefined
      ? { expectedBinding: options.expectedBinding }
      : {}),
    ...(options.coverage !== undefined ? { coverage: options.coverage } : {}),
  });
  return { result, decision };
}

export interface TraceContractModeComparison {
  input: "saved-trace";
  legacy: TraceContractDecision;
  strict: TraceContractDecision;
  changed: boolean;
}

/**
 * Compare legacy and strict decisions on the same saved input without
 * rerunning the agent.
 *
 * @experimental Additive in 6.32.
 */
export function compareTraceContractModes(
  input: TraceCheckInput,
  contract: TraceContractInput,
  options: EvaluateTraceContractDecisionOptions = {},
): TraceContractModeComparison {
  const legacy = evaluateTraceContractDecision(input, contract, {
    ...options,
    strict: false,
  }).decision;
  const strict = evaluateTraceContractDecision(input, contract, {
    ...options,
    strict: true,
  }).decision;
  return {
    input: "saved-trace",
    legacy,
    strict,
    changed:
      legacy.status !== strict.status ||
      JSON.stringify(legacy.firstMismatch ?? null) !==
        JSON.stringify(strict.firstMismatch ?? null),
  };
}

/**
 * Render a local offline decision report. Does not fetch network resources.
 *
 * @experimental Additive in 6.32.
 */
export function formatTraceContractDecisionReport(
  decision: TraceContractDecision,
): string {
  const mismatch = decision.firstMismatch
    ? `${decision.firstMismatch.ruleId} ${decision.firstMismatch.path ?? ""} ${decision.firstMismatch.message}`.trim()
    : "none";
  const eventIds =
    decision.sourceEventIds.length > 0
      ? decision.sourceEventIds.map((id) => `<li><code>${escapeHtml(id)}</code></li>`).join("")
      : "<li>none recorded</li>";
  const stale =
    decision.status === "not_evaluated"
      ? [
          '<p id="binding-status" role="status">',
          "This result is not bound to the requested run, policy revision, or fixture revision.",
          "</p>",
        ].join("")
      : "";
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>TraceContract decision</title>",
    "<style>",
    "html{color-scheme:light}",
    "body{font-family:sans-serif;line-height:1.4;margin:1.5rem;max-width:48rem;color:#111;background:#fff}",
    "a{color:#0645ad}",
    "a:focus,main:focus,[tabindex]:focus{outline:2px solid #111;outline-offset:2px}",
    "code{font-family:ui-monospace,monospace}",
    "</style>",
    "</head>",
    "<body>",
    '<a href="#first-mismatch">Skip to first mismatch</a>',
    '<nav aria-label="Decision report">',
    '<a href="#decision">Decision</a> · ',
    '<a href="#failed-call">Failed call</a> · ',
    '<a href="#first-mismatch">First mismatch</a>',
    "</nav>",
    '<main id="decision" tabindex="-1">',
    `<h1>Decision: ${escapeHtml(decision.status)}</h1>`,
    stale,
    `<p>Schema ${escapeHtml(decision.schemaVersion)}; mode ${escapeHtml(decision.mode)}; coverage ${escapeHtml(decision.coverage)}.</p>`,
    `<p>Run: ${escapeHtml(decision.runId ?? "unbound")}</p>`,
    `<p>Policy: ${escapeHtml(decision.policy.status)}${decision.policy.invalidPath ? ` (${escapeHtml(decision.policy.invalidPath)})` : ""}</p>`,
    `<p>Execution: ${escapeHtml(decision.execution.status)}; observed effect: ${escapeHtml(decision.observedEffect.status)}; sharing: ${escapeHtml(decision.sharing.status)}; integrity: ${escapeHtml(decision.integrity.status)}.</p>`,
    `<p>Active rules: ${escapeHtml(decision.activeRuleIds.join(", ") || "none")}</p>`,
    '<section id="failed-call" tabindex="-1">',
    "<h2>Failed call</h2>",
    "<p>Locate the call from these source event IDs. This report does not include a prompt or raw document.</p>",
    `<ul>${eventIds}</ul>`,
    "</section>",
    '<section id="first-mismatch" tabindex="-1">',
    "<h2>First mismatch</h2>",
    `<p>${escapeHtml(mismatch)}</p>`,
    "</section>",
    ...(decision.prerequisiteFindings !== undefined
      ? [
          '<section id="prerequisites">',
          "<h2>Prerequisites per action</h2>",
          "<ul>",
          ...decision.prerequisiteFindings.map(
            (finding) =>
              `<li><strong>${escapeHtml(finding.decision)}</strong> <code>${escapeHtml(finding.reasonCode)}</code>: ${escapeHtml(finding.message)}</li>`,
          ),
          "</ul>",
          "</section>",
        ]
      : []),
    `<p>${escapeHtml(decision.remediation ?? "No remediation recorded.")}</p>`,
    "</main>",
    "</body></html>",
    "",
  ].join("\n");
}

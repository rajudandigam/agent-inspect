import { describe, expect, it } from "vitest";

import {
  compareTraceContractModes,
  decideTraceContract,
  evaluateTraceContractDecision,
  formatTraceContractDecisionReport,
} from "../../src/checks/contract-decision.js";
import { defineTraceContract, evaluateTraceContract } from "../../src/checks/contract.js";
import type { TraceReadResult } from "../../src/readers/index.js";
import type { InspectNode, InspectRunTree } from "../../src/types/inspect-event.js";
import type { PersistedInspectEvent } from "../../src/types/persisted-inspect-event.js";

function persisted(
  eventId: string,
  overrides: Partial<PersistedInspectEvent> = {},
): PersistedInspectEvent {
  return {
    schemaVersion: "0.2",
    eventId,
    runId: "run-decision",
    kind: "LOGIC",
    name: eventId,
    status: "ok",
    timestamp: "2026-07-11T00:00:01.000Z",
    confidence: "explicit",
    source: { type: "manual" },
    ...overrides,
  };
}

function node(event: PersistedInspectEvent): InspectNode {
  return {
    event: {
      eventId: event.eventId,
      runId: event.runId,
      parentId: event.parentId,
      kind: event.kind,
      name: event.name,
      status: event.status === "unknown" ? undefined : event.status,
      timestamp: Date.parse(event.timestamp),
      durationMs: event.durationMs,
      attributes: event.attributes,
      confidence: event.confidence,
      source: { type: "manual" },
    },
    children: [],
    depth: 1,
  };
}

function readResult(events: PersistedInspectEvent[], status: InspectRunTree["status"] = "ok"): TraceReadResult {
  const children = events.map((event) => node(event));
  const kinds = {
    RUN: 0,
    AGENT: 0,
    LLM: 0,
    TOOL: 0,
    CHAIN: 0,
    RETRIEVER: 0,
    DECISION: 0,
    RESULT: 0,
    ERROR: 0,
    LOGIC: 0,
    LOG: 0,
    OUTCOME: 0,
  };
  for (const event of events) {
    kinds[event.kind] += 1;
  }
  return {
    format: "agent-inspect-jsonl",
    events,
    runs: [
      {
        runId: "run-decision",
        name: "decision",
        status,
        children,
        metadata: {
          totalEvents: children.length,
          confidenceBreakdown: {
            explicit: children.length,
            correlated: 0,
            heuristic: 0,
            unknown: 0,
          },
          kinds,
        },
      },
    ],
    warnings: [],
    unsupportedFields: [],
    sourceFiles: [],
  };
}

function tool(name: string): PersistedInspectEvent {
  return persisted(`tool-${name}`, {
    kind: "TOOL",
    name: `tool:${name}`,
    attributes: { toolName: name },
    startedAt: "2026-07-11T00:00:01.000Z",
    endedAt: "2026-07-11T00:00:02.000Z",
  });
}

function outcome(
  name: string,
  status: "passed" | "failed" | "unknown" | "skipped",
  eventId = `out-${name}-${status}`,
): PersistedInspectEvent {
  return persisted(eventId, {
    kind: "OUTCOME",
    name,
    status: status === "passed" ? "ok" : "error",
    attributes: { outcomeName: name, outcomeStatus: status },
  });
}

describe("trace contract decisions", () => {
  it("keeps a required observation present even when it failed", () => {
    const read = readResult([outcome("refund-settled", "failed")]);
    const requiredOnly = evaluateTraceContract(
      { read },
      defineTraceContract({ observations: { required: ["refund-settled"] } }),
    );
    expect(requiredOnly.status).toBe("pass");

    const failed = evaluateTraceContract(
      { read },
      defineTraceContract({
        observations: { required: ["refund-settled"], failOn: ["failed"] },
      }),
    );
    expect(failed.status).toBe("fail");
    expect(failed.findings.some((finding) => finding.ruleId === "contract.observation.required")).toBe(
      false,
    );
    expect(failed.findings.some((finding) => finding.ruleId === "outcome.status")).toBe(true);
  });

  it.each([
    ["missing", [] as PersistedInspectEvent[], "fail"],
    ["passed", [outcome("refund-settled", "passed")], "pass"],
    ["failed", [outcome("refund-settled", "failed")], "fail"],
    ["unknown", [outcome("refund-settled", "unknown")], "fail"],
    ["skipped", [outcome("refund-settled", "skipped")], "fail"],
    [
      "failure-then-recovery",
      [outcome("refund-settled", "failed", "out-fail"), outcome("refund-settled", "passed", "out-pass")],
      "fail",
    ],
    [
      "recovery-then-failure",
      [outcome("refund-settled", "passed", "out-pass"), outcome("refund-settled", "failed", "out-fail")],
      "fail",
    ],
  ] as const)("observation presence/success: %s", (_name, events, expected) => {
    const result = evaluateTraceContract(
      { read: readResult([...events]) },
      defineTraceContract({
        observations: {
          required: ["refund-settled"],
          failOn: ["failed", "unknown", "skipped"],
        },
      }),
    );
    expect(result.status).toBe(expected);
  });

  it.each([
    ["expected source", "expected-source-returned", "passed", "pass"],
    ["wrong or empty", "expected-source-returned", "failed", "fail"],
    ["unrelated pass", "fixture-ready", "passed", "fail"],
  ] as const)("requires the named lookup outcome for %s", (_label, name, status, expected) => {
    const read = readResult([tool("retrieve-documents"), outcome(name, status)]);
    const { result } = evaluateTraceContractDecision(
      { read },
      {
        tools: { required: ["retrieve-documents"] },
        observations: {
          required: ["expected-source-returned"],
          failOn: ["failed", "unknown", "skipped"],
        },
      },
      { strict: true },
    );
    expect(result.status).toBe(expected);
    if (name === "fixture-ready") {
      expect(result.findings.some((finding) => finding.ruleId === "contract.observation.required")).toBe(
        true,
      );
    }
  });

  it("lets a required retrieval tool pass when the named source observation is absent", () => {
    const read = readResult([tool("retrieve-documents")]);
    const requiredTool = evaluateTraceContract(
      { read },
      defineTraceContract({ tools: { required: ["retrieve-documents"] } }),
    );
    expect(requiredTool.status).toBe("pass");

    const named = evaluateTraceContract(
      { read },
      defineTraceContract({
        tools: { required: ["retrieve-documents"] },
        observations: {
          required: ["expected-source-returned"],
          failOn: ["failed", "unknown", "skipped"],
        },
      }),
    );
    expect(named.status).toBe("fail");
    expect(named.findings.some((finding) => finding.ruleId === "contract.observation.required")).toBe(
      true,
    );
  });

  it("does not treat a finished run as complete coverage", () => {
    const read = readResult([tool("write_refund")], "ok");
    const { decision } = evaluateTraceContractDecision(
      { read },
      { tools: { forbidden: ["search_docs"] } },
    );
    expect(decision.status).toBe("satisfied");
    expect(decision.coverage).toBe("unknown");
    expect(decision.observedEffect.status).toBe("unassessed");
    expect(decision.sharing.status).toBe("not_evaluated");
    expect(decision.integrity.status).toBe("not_evaluated");
  });

  it("shows not_evaluated when the viewer binding does not match", () => {
    const read = readResult([tool("write_refund")]);
    const evaluated = evaluateTraceContractDecision(
      { read },
      { tools: { required: ["write_refund"] } },
      { policyRevision: "p1", fixtureRevision: "f1" },
    );
    const decision = decideTraceContract({
      contract: { tools: { required: ["write_refund"] } },
      result: evaluated.result,
      binding: { runId: evaluated.result.runId, policyRevision: "p1", fixtureRevision: "f1" },
      expectedBinding: { runId: "other-run", policyRevision: "p1", fixtureRevision: "f1" },
    });
    expect(decision.status).toBe("not_evaluated");
  });

  it("compares legacy and strict decisions on the same saved typo input", () => {
    const read = readResult([tool("write_refund")]);
    const comparison = compareTraceContractModes(
      { read },
      { tools: { forbiden: ["write_refund"] } } as never,
    );
    expect(comparison.legacy.status).toBe("satisfied");
    expect(comparison.strict.status).toBe("invalid_policy");
    expect(comparison.strict.policy.invalidPath).toBe("contract.tools.forbiden");
    expect(comparison.changed).toBe(true);
    expect(comparison.strict.execution.status).toBe("not_evaluated");
  });

  it("escapes offline report text", () => {
    const html = formatTraceContractDecisionReport({
      schemaVersion: "1.0",
      status: "violated",
      mode: "strict",
      sourceEventIds: [],
      activeRuleIds: ["tool.usage"],
      selectors: [],
      requiredFields: [],
      selectionCount: 1,
      coverage: "unknown",
      missingFields: [],
      firstMismatch: {
        ruleId: "tool.usage",
        reasonCode: "tool.usage",
        message: "<script>alert(1)</script>",
      },
      execution: { status: "fail" },
      policy: { status: "valid" },
      observedEffect: { status: "unassessed" },
      sharing: { status: "not_evaluated" },
      integrity: { status: "not_evaluated" },
    });
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain('href="#first-mismatch"');
    expect(html).toContain('id="first-mismatch"');
    expect(html).toContain('id="failed-call"');
    expect(html).toContain("<main");
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("color:#111;background:#fff");
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("escapes source event ids and reports a stale binding without prompts", () => {
    const html = formatTraceContractDecisionReport({
      schemaVersion: "1.0",
      status: "not_evaluated",
      mode: "strict",
      runId: "run-a",
      sourceEventIds: ['evt-<script>alert(1)</script>'],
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
      remediation:
        "Recompute the decision against the exact run, policy revision, and fixture revision.",
    });
    expect(html).toContain("evt-&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain('id="binding-status"');
    expect(html).toContain("not bound to the requested run");
    expect(html).not.toMatch(/raw document text|customer document/i);
    expect(html).toContain("does not include a prompt or raw document");
  });
});

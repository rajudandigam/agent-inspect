import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import {
  checks,
  evalRun,
  evalTraceContract,
  renderEvalMarkdown,
  type EvalRunResult,
} from "../src/index.js";
import type { TraceReadResult } from "agent-inspect/readers";

type Run = TraceReadResult["runs"][number];
type Node = Run["children"][number];

function node(
  eventId: string,
  kind: Node["event"]["kind"],
  name: string,
  options: {
    parentId?: string;
    depth?: number;
    status?: Node["event"]["status"];
    attributes?: Record<string, unknown>;
    children?: Node[];
  } = {},
): Node {
  return {
    depth: options.depth ?? 0,
    event: {
      eventId,
      runId: "run-eval",
      kind,
      name,
      timestamp: 1,
      confidence: "explicit",
      source: { type: "manual" },
      ...(options.parentId !== undefined ? { parentId: options.parentId } : {}),
      ...(options.status !== undefined ? { status: options.status } : {}),
      ...(options.attributes !== undefined ? { attributes: options.attributes } : {}),
    },
    children: options.children ?? [],
  };
}

function read(run: Partial<Run> = {}): TraceReadResult {
  const retrieval = node("event-retrieval", "RETRIEVER", "retrieveDocs");
  const tool = node("event-tool", "TOOL", "searchDocs", {
    attributes: { retryCount: 1 },
  });
  const llm = node("event-llm", "LLM", "generateAnswer");
  const decision = node("event-decision", "DECISION", "chooseVariant", {
    attributes: { variant: "A", confidence: "high" },
  });
  const baseRun: Run = {
    runId: "run-eval",
    name: "eval fixture",
    status: "ok",
    durationMs: 1200,
    startedAt: 1,
    endedAt: 2,
    children: [retrieval, tool, llm, decision],
    metadata: {
      totalEvents: 4,
      confidenceBreakdown: {
        explicit: 4,
        correlated: 0,
        heuristic: 0,
        unknown: 0,
      },
      kinds: {
        RUN: 0,
        AGENT: 0,
        LLM: 1,
        TOOL: 1,
        CHAIN: 0,
        RETRIEVER: 1,
        DECISION: 1,
        RESULT: 0,
        ERROR: 0,
        LOGIC: 0,
        LOG: 0,
        OUTCOME: 0,
      },
    },
  };

  const selectedRun = { ...baseRun, ...run };
  return {
    format: "agent-inspect-jsonl",
    runs: [selectedRun],
    events: [
      {
        schemaVersion: "1.0",
        eventId: "event-llm",
        runId: "run-eval",
        kind: "LLM",
        name: "generateAnswer",
        timestamp: "2026-06-27T00:00:00.000Z",
        confidence: "explicit",
        source: { type: "manual" },
        tokenUsage: { input: 100, output: 50, total: 150 },
      },
    ],
    warnings: [],
    unsupportedFields: [],
    sourceFiles: ["fixture.jsonl"],
  };
}

function findingIds(result: EvalRunResult): string[] {
  return result.findings.map((finding) => finding.ruleId);
}

function expectInvalidEval(
  result: EvalRunResult,
  index?: number,
  sentinel?: string,
): void {
  expect(result.ok).toBe(false);
  expect(result.status).toBe("error");
  expect(result.diagnostics).toHaveLength(1);
  expect(result.diagnostics[0]?.code).toBe("AI_EVAL_INVALID_ARGUMENTS");
  expect(result.diagnostics[0]?.severity).toBe("error");
  expect(result.summary.passed).toBe(0);
  expect(result.findings).toEqual([]);
  if (index !== undefined) {
    expect(result.diagnostics[0]?.message).toContain(`checks[${index}]`);
  }
  if (sentinel !== undefined) {
    expect(JSON.stringify(result)).not.toContain(sentinel);
  }
}

describe("@agent-inspect/eval", () => {
  it("passes deterministic eval checks over a normalized local trace", async () => {
    const result = await evalRun(read(), {
      checks: [
        checks.requireSuccess(),
        checks.requiredTools(["searchDocs"]),
        checks.forbiddenTools(["deleteAccount"]),
        checks.maxDurationMs(2000),
        checks.maxDepth(2),
        checks.maxRetries(2),
        checks.maxTotalTokens(200),
        checks.noFailedSteps(),
        checks.requiredRetrievalBeforeGeneration(),
        checks.requiredDecisionMetadata(["variant", "confidence"]),
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe("pass");
    expect(result.summary).toEqual({ passed: 10, failed: 0, warnings: 0, errors: 0 });
    expect(result.findings).toEqual([]);
    expect(result.runId).toBe("run-eval");
  });

  it("returns stable findings without raw payload leakage", async () => {
    const result = await evalRun(
      read({
        status: "error",
        children: [
          node("event-llm", "LLM", "generateAnswer", {
            status: "error",
            attributes: { prompt: "raw prompt should not leak" },
          }),
          node("event-tool", "TOOL", "deleteAccount"),
          node("event-decision", "DECISION", "chooseVariant", {
            attributes: { variant: "B" },
          }),
        ],
      }),
      {
        checks: [
          checks.requireSuccess(),
          checks.forbiddenTools(["deleteAccount"]),
          checks.noFailedSteps(),
          checks.requiredRetrievalBeforeGeneration(),
          checks.requiredDecisionMetadata(["confidence"]),
        ],
      },
    );

    const serialized = JSON.stringify(result);
    expect(result.ok).toBe(false);
    expect(result.status).toBe("fail");
    expect(findingIds(result)).toEqual([
      "eval.forbiddenTools",
      "eval.noFailedSteps",
      "eval.requiredDecisionMetadata",
      "eval.requiredRetrievalBeforeGeneration",
      "eval.requireSuccess",
    ]);
    expect(serialized).not.toContain("raw prompt should not leak");
    expect(result.findings[0]?.evidence[0]?.eventId).toBe("event-tool");
  });

  it("reports token, duration, depth, retry, and missing tool failures", async () => {
    const result = await evalRun(read(), {
      checks: [
        checks.requiredTools(["searchDocs", "missingTool"]),
        checks.maxDurationMs(100),
        checks.maxDepth(-1),
        checks.maxRetries(0),
        checks.maxTotalTokens(10),
      ],
    });

    expect(findingIds(result)).toEqual([
      "eval.maxDepth",
      "eval.maxDurationMs",
      "eval.maxRetries",
      "eval.maxTotalTokens",
      "eval.requiredTools",
    ]);
    expect(result.summary.failed).toBe(5);
  });

  it("fails maxTotalTokens when LLM events record no measurable usage", async () => {
    const result = await evalRun(
      {
        ...read(),
        events: [
          {
            schemaVersion: "1.0",
            eventId: "event-llm",
            runId: "run-eval",
            kind: "LLM",
            name: "generateAnswer",
            timestamp: "2026-06-27T00:00:00.000Z",
            confidence: "explicit",
            source: { type: "manual" },
          },
        ],
      },
      { checks: [checks.maxTotalTokens(5)] },
    );

    expect(result.ok).toBe(false);
    expect(result.status).toBe("fail");
    expect(findingIds(result)).toEqual(["eval.maxTotalTokens"]);
    expect(result.findings[0]?.actual).toMatchObject({ reason: "unverifiable" });
    expect(result.findings[0]?.message).toContain("measurable total token usage");
  });

  it("fails maxTotalTokens when reader discarded malformed evidence (N1)", async () => {
    const result = await evalRun(
      {
        ...read(),
        events: [
          {
            schemaVersion: "1.0",
            eventId: "event-llm",
            runId: "run-eval",
            kind: "LLM",
            name: "generateAnswer",
            timestamp: "2026-06-27T00:00:00.000Z",
            confidence: "explicit",
            source: { type: "manual" },
            tokenUsage: { total: 1 },
          },
        ],
        warnings: [
          {
            code: "invalid_persisted_event_rows",
            message:
              "Skipped 1 invalid persisted inspect event row(s) while reading AgentInspect JSONL.",
            severity: "warning",
            line: 2,
          },
        ],
      },
      { checks: [checks.maxTotalTokens(5)] },
    );

    expect(result.ok).toBe(false);
    expect(result.status).toBe("fail");
    expect(findingIds(result)).toEqual(["eval.maxTotalTokens"]);
    expect(result.findings[0]?.actual).toMatchObject({
      reason: "unverifiable",
      discardedEvidence: true,
    });
    expect(result.findings[0]?.message).toContain("discarded while reading");
  });

  it("counts a paired LLM start+complete as one logical call for maxTotalTokens (N2)", async () => {
    const start = {
      schemaVersion: "0.2" as const,
      eventId: "llm-start",
      runId: "run-eval",
      kind: "LLM" as const,
      name: "llm:chat",
      status: "running" as const,
      timestamp: "2026-01-01T00:00:00.000Z",
      confidence: "explicit" as const,
      source: { type: "manual" as const },
      attributes: { legacyEvent: "step_started", stepId: "step-llm" },
    };
    const complete = {
      schemaVersion: "0.2" as const,
      eventId: "llm-complete",
      runId: "run-eval",
      kind: "LLM" as const,
      name: "llm:chat",
      status: "ok" as const,
      timestamp: "2026-01-01T00:00:01.000Z",
      confidence: "explicit" as const,
      source: { type: "manual" as const },
      tokenUsage: { input: 1200, output: 300, total: 1500 },
      attributes: { legacyEvent: "step_completed", stepId: "step-llm" },
    };

    for (const [limit, expected] of [
      [1499, "fail"],
      [1500, "pass"],
      [1501, "pass"],
    ] as const) {
      const result = await evalRun(
        { ...read(), events: [start, complete] },
        { checks: [checks.maxTotalTokens(limit)] },
      );
      expect(result.status, `limit ${limit}`).toBe(expected);
    }
  });

  it("does not double-count when start and complete both carry the same total (N2)", async () => {
    const start = {
      schemaVersion: "0.2" as const,
      eventId: "llm-start",
      runId: "run-eval",
      kind: "LLM" as const,
      name: "llm:chat",
      status: "running" as const,
      timestamp: "2026-01-01T00:00:00.000Z",
      confidence: "explicit" as const,
      source: { type: "manual" as const },
      tokenUsage: { total: 4 },
      attributes: { legacyEvent: "step_started", stepId: "step-x" },
    };
    const complete = {
      schemaVersion: "0.2" as const,
      eventId: "llm-complete",
      runId: "run-eval",
      kind: "LLM" as const,
      name: "llm:chat",
      status: "ok" as const,
      timestamp: "2026-01-01T00:00:01.000Z",
      confidence: "explicit" as const,
      source: { type: "manual" as const },
      tokenUsage: { total: 4 },
      attributes: { legacyEvent: "step_completed", stepId: "step-x" },
    };

    const result = await evalRun(
      { ...read(), events: [start, complete] },
      { checks: [checks.maxTotalTokens(5)] },
    );
    expect(result.status).toBe("pass");
    expect(result.findings).toEqual([]);
  });

  it("ignores unpaired running LLM starts for maxTotalTokens (N2 pin)", async () => {
    const result = await evalRun(
      {
        ...read(),
        events: [
          {
            schemaVersion: "0.2",
            eventId: "llm-running",
            runId: "run-eval",
            kind: "LLM",
            name: "llm:chat",
            status: "running",
            timestamp: "2026-01-01T00:00:00.000Z",
            confidence: "explicit",
            source: { type: "manual" },
            attributes: { legacyEvent: "step_started", stepId: "open" },
          },
        ],
      },
      { checks: [checks.maxTotalTokens(5)] },
    );
    // Matches createLlmUsageRule: unfinished LLM rows are not finishedEvents.
    expect(result.status).toBe("pass");
  });

  it("preserves raw EvalContext.events for custom rules after N2 projection", async () => {
    const start = {
      schemaVersion: "0.2" as const,
      eventId: "llm-start",
      runId: "run-eval",
      kind: "LLM" as const,
      name: "llm:chat",
      status: "running" as const,
      timestamp: "2026-01-01T00:00:00.000Z",
      confidence: "explicit" as const,
      source: { type: "manual" as const },
      attributes: { legacyEvent: "step_started", stepId: "step-llm" },
    };
    const complete = {
      schemaVersion: "0.2" as const,
      eventId: "llm-complete",
      runId: "run-eval",
      kind: "LLM" as const,
      name: "llm:chat",
      status: "ok" as const,
      timestamp: "2026-01-01T00:00:01.000Z",
      confidence: "explicit" as const,
      source: { type: "manual" as const },
      tokenUsage: { total: 10 },
      attributes: { legacyEvent: "step_completed", stepId: "step-llm" },
    };

    let rawLlmCount = -1;
    const custom = {
      id: "custom.rawLlmCount",
      category: "custom" as const,
      severity: "error" as const,
      evaluate(context: { events: readonly { kind: string }[] }) {
        rawLlmCount = context.events.filter((e) => e.kind === "LLM").length;
        return [];
      },
    };

    const result = await evalRun(
      { ...read(), events: [start, complete] },
      { checks: [checks.maxTotalTokens(10), custom] },
    );
    expect(result.status).toBe("pass");
    expect(rawLlmCount).toBe(2);
  });

  it("passes maxTotalTokens when synthesized input+output stays under the limit", async () => {
    const result = await evalRun(
      {
        ...read(),
        events: [
          {
            schemaVersion: "1.0",
            eventId: "event-llm",
            runId: "run-eval",
            kind: "LLM",
            name: "generateAnswer",
            timestamp: "2026-06-27T00:00:00.000Z",
            confidence: "explicit",
            source: { type: "manual" },
            tokenUsage: { input: 2, output: 2 },
          },
        ],
      },
      { checks: [checks.maxTotalTokens(5)] },
    );

    expect(result.ok).toBe(true);
    expect(result.status).toBe("pass");
    expect(result.findings).toEqual([]);
  });

  it("passes deterministic grounding heuristics over local trace attributes", async () => {
    const result = await evalRun(
      read({
        children: [
          node("event-retrieval", "RETRIEVER", "retrieveDocs", {
            attributes: {
              documents: [
                {
                  id: "doc-guide",
                  text: "AgentInspect keeps evals local and deterministic for CI.",
                },
              ],
              sourceIds: ["doc-guide"],
            },
          }),
          node("event-llm", "LLM", "generateAnswer", {
            attributes: {
              answer:
                "AgentInspect evals are \"local and deterministic\" for CI [doc-guide].",
              citations: ["doc-guide"],
            },
          }),
        ],
      }),
      {
        checks: [
          checks.contextOverlap({ minOverlap: 0.2 }),
          checks.quoteOverlap(),
          checks.citationPresence(),
          checks.requiredSourceIds(["doc-guide"]),
          checks.answerLengthBounds({ minWords: 5, maxWords: 20 }),
          checks.bannedUnsupportedPhrases(["not enough context"]),
        ],
      },
    );

    expect(result.ok).toBe(true);
    expect(result.findings).toEqual([]);
  });

  it("reports grounding failures without raw answer or context leakage", async () => {
    const result = await evalRun(
      read({
        children: [
          node("event-retrieval", "RETRIEVER", "retrieveDocs", {
            attributes: {
              documents: [
                {
                  id: "doc-safe",
                  text: "private context phrase should not leak",
                },
              ],
            },
          }),
          node("event-llm", "LLM", "generateAnswer", {
            attributes: {
              answer:
                "unrelated secret answer should not leak and I don't have enough information",
            },
          }),
        ],
      }),
      {
        checks: [
          checks.contextOverlap({ minOverlap: 0.8, minSharedTerms: 3 }),
          checks.quoteOverlap(),
          checks.citationPresence(),
          checks.requiredSourceIds(["doc-required"]),
          checks.answerLengthBounds({ maxWords: 3 }),
          checks.bannedUnsupportedPhrases(),
        ],
      },
    );

    const serialized = JSON.stringify(result);
    expect(findingIds(result)).toEqual([
      "eval.answerLengthBounds",
      "eval.bannedUnsupportedPhrases",
      "eval.citationPresence",
      "eval.contextOverlap",
      "eval.quoteOverlap",
      "eval.requiredSourceIds",
    ]);
    expect(serialized).not.toContain("private context phrase should not leak");
    expect(serialized).not.toContain("unrelated secret answer should not leak");
  });

  it("renders a deterministic markdown summary", async () => {
    const result = await evalRun(read({ status: "error" }), {
      checks: [checks.requireSuccess()],
    });

    expect(renderEvalMarkdown(result)).toContain("Status: fail");
    expect(renderEvalMarkdown(result)).toContain("eval.requireSuccess");
  });

  it("returns an error result for unreadable local input", async () => {
    const result = await evalRun("/definitely/missing/trace.jsonl");

    expect(result.ok).toBe(false);
    expect(result.status).toBe("error");
    expect(result.diagnostics[0]?.code).toBe("AI_EVAL_UNSUPPORTED_FORMAT");
  });

  it("keeps omitted evalRun options on the requireSuccess default", async () => {
    const result = await evalRun(read());

    expect(result.ok).toBe(true);
    expect(result.status).toBe("pass");
    expect(result.findings).toEqual([]);
  });

  it("fails a missing required tool when checks uses the documented key", async () => {
    const result = await evalRun(read(), {
      checks: [checks.requiredTools(["deliberately-missing"])],
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe("fail");
    expect(findingIds(result)).toEqual(["eval.requiredTools"]);
  });

  it("rejects evalRun rules instead of falling back to default checks", async () => {
    const result = await evalRun(read(), {
      rules: [checks.requiredTools(["deliberately-missing"])],
    } as never);

    expect(result.ok).toBe(false);
    expect(result.status).toBe("error");
    expect(result.diagnostics[0]?.code).toBe("AI_EVAL_INVALID_ARGUMENTS");
    expect(result.diagnostics[0]?.message).toBe("evalRun expects checks, not rules.");
    expect(result.diagnostics[0]?.message).not.toContain("deliberately-missing");
    expect(result.findings).toEqual([]);
  });

  it("rejects evalRun options that mix checks with rules", async () => {
    const result = await evalRun(read(), {
      checks: [checks.requireSuccess()],
      rules: [checks.requiredTools(["deliberately-missing"])],
    } as never);

    expect(result.status).toBe("error");
    expect(result.diagnostics[0]?.message).toBe("evalRun expects checks, not rules.");
  });

  it("rejects null, non-array, and unknown evalRun options", async () => {
    const nullOptions = await evalRun(read(), null as never);
    expect(nullOptions.status).toBe("error");
    expect(nullOptions.diagnostics[0]?.code).toBe("AI_EVAL_INVALID_ARGUMENTS");

    const nonArray = await evalRun(read(), { checks: null } as never);
    expect(nonArray.status).toBe("error");
    expect(nonArray.diagnostics[0]?.message).toBe("evalRun checks must be an array.");

    const unknown = await evalRun(read(), { selects: ["eval.requireSuccess"] } as never);
    expect(unknown.status).toBe("error");
    expect(unknown.diagnostics[0]?.message).toBe(
      "Unknown evalRun option: selects. Use checks, runId, or format.",
    );
  });

  it("keeps an explicit empty checks array distinct from omitted defaults", async () => {
    const result = await evalRun(read({ status: "error" }), { checks: [] });

    expect(result.ok).toBe(true);
    expect(result.status).toBe("pass");
    expect(result.findings).toEqual([]);
  });

  it("rejects invalid evalRun options before reading a missing trace", async () => {
    const result = await evalRun("/definitely/missing/trace.jsonl", {
      rules: [checks.requireSuccess()],
    } as never);

    expect(result.status).toBe("error");
    expect(result.diagnostics[0]?.code).toBe("AI_EVAL_INVALID_ARGUMENTS");
  });

  it("keeps existing evalRun option guards for typos, explicit undefined checks, runId, and format", async () => {
    const typo = await evalRun(read(), { chekcs: [checks.requireSuccess()] } as never);
    expectInvalidEval(typo);
    expect(typo.diagnostics[0]?.message).toBe(
      "Unknown evalRun option: chekcs. Use checks, runId, or format.",
    );

    const explicitUndefined = await evalRun(read(), { checks: undefined } as never);
    expectInvalidEval(explicitUndefined);
    expect(explicitUndefined.diagnostics[0]?.message).toBe("evalRun checks must be an array.");

    const withRunAndFormat = await evalRun(read(), {
      checks: [checks.requireSuccess()],
      runId: "run-eval",
      format: "auto",
    });
    expect(withRunAndFormat.ok).toBe(true);
    expect(withRunAndFormat.runId).toBe("run-eval");
  });

  it.each([
    ["null entry", [null], 0],
    ["undefined entry", [undefined], 0],
    ["sparse hole", Array(1), 0],
    ["primitive entry", ["DEMO_MARKER_72"], 0],
    ["missing id", [{ category: "custom", evaluate() { return []; } }], 0],
    ["empty id", [{ id: "", category: "custom", evaluate() { return []; } }], 0],
    ["whitespace id", [{ id: "  ", category: "custom", evaluate() { return []; } }], 0],
    ["numeric id", [{ id: 42, category: "custom", evaluate() { return []; } }], 0],
    [
      "missing evaluator",
      [{ id: "DEMO_MARKER_72", category: "custom" }],
      0,
    ],
    [
      "non-callable evaluator",
      [{ id: "DEMO_MARKER_72", category: "custom", evaluate: 5 }],
      0,
    ],
  ] as const)("rejects a malformed check entry: %s", async (_name, entries, index) => {
    const result = await evalRun(read(), { checks: entries } as never);
    expectInvalidEval(result, index, "DEMO_MARKER_72");
  });

  it("reports the first invalid check index and does not run a later valid callback", async () => {
    let called = 0;
    const valid = {
      id: "later-valid",
      category: "custom" as const,
      evaluate() {
        called += 1;
        return [];
      },
    };
    const firstInvalid = await evalRun(read(), {
      checks: [null, valid],
    } as never);
    expectInvalidEval(firstInvalid, 0);
    expect(called).toBe(0);

    const secondInvalid = await evalRun(read(), {
      checks: [valid, { id: "DEMO_MARKER_72", category: "custom" }],
    } as never);
    expectInvalidEval(secondInvalid, 1, "DEMO_MARKER_72");
    expect(called).toBe(0);
  });

  it("rejects a malformed check entry before reading a missing trace", async () => {
    const result = await evalRun("/definitely/missing/trace.jsonl", {
      checks: [null],
    } as never);
    expectInvalidEval(result, 0);
  });

  it("does not invoke an otherwise valid rule when a later entry is invalid", async () => {
    let called = 0;
    const result = await evalRun(read(), {
      checks: [
        {
          id: "counting",
          category: "custom",
          evaluate() {
            called += 1;
            return [];
          },
        },
        { id: "z", category: "custom" },
      ],
    } as never);

    expectInvalidEval(result, 1);
    expect(called).toBe(0);
  });

  it("accepts frozen valid checks, a custom evaluator, and duplicate supported rule instances", async () => {
    const frozen = Object.freeze({
      runId: "run-eval",
      format: "auto" as const,
      checks: Object.freeze([checks.requireSuccess(), checks.requiredTools(["searchDocs"])]),
    });
    const frozenResult = await evalRun(read(), frozen);
    expect(frozenResult.ok).toBe(true);
    expect(frozenResult.summary.passed).toBe(2);

    const custom = await evalRun(read(), {
      checks: [
        {
          id: "custom-ok",
          category: "custom",
          evaluate() {
            return [];
          },
        },
      ],
    });
    expect(custom.ok).toBe(true);
    expect(custom.summary.passed).toBe(1);

    const duplicates = await evalRun(read(), {
      checks: [checks.requireSuccess(), checks.requireSuccess()],
    });
    expect(duplicates.ok).toBe(true);
    expect(duplicates.summary.passed).toBe(2);
  });

  it("preserves AI_EVAL_RULE_FAILED when a structurally valid rule throws", async () => {
    const result = await evalRun(read(), {
      checks: [
        {
          id: "throws",
          category: "custom",
          evaluate() {
            throw new Error("fixture");
          },
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe("error");
    expect(result.diagnostics[0]?.code).toBe("AI_EVAL_RULE_FAILED");
    expect(result.diagnostics[0]?.ruleId).toBe("throws");
  });

  it("evaluates a TraceContract through the shared decision object", async () => {
    const evaluated = await evalTraceContract(read(), {
      run: { allowedStatuses: ["ok"] },
    });

    expect(evaluated.result.status).toBe("pass");
    expect(evaluated.decision.status).toBe("satisfied");
    expect(evaluated.decision.schemaVersion).toBe("1.0");
    expect(evaluated.decision.coverage).toBe("unknown");
    expect(evaluated.decision.mode).toBe("strict");
  });

  it("rejects a misspelled contract key by default and retains an explicit legacy fallback", async () => {
    const contract = { tools: { forbiden: ["searchDocs"] } } as never;
    const evaluated = await evalTraceContract(read(), contract);
    expect(evaluated.result.status).toBe("error");
    expect(evaluated.decision.status).toBe("invalid_policy");
    expect(evaluated.decision.mode).toBe("strict");

    const legacy = await evalTraceContract(read(), contract, { strict: false });
    expect(legacy.result.status).toBe("pass");
    expect(legacy.decision.status).toBe("satisfied");
    expect(legacy.decision.mode).toBe("legacy");
  });

  it("rejects a misspelled contract key before eval evaluation under strict mode", async () => {
    const evaluated = await evalTraceContract(
      read(),
      { tools: { forbiden: ["searchDocs"] } } as never,
      { strict: true },
    );

    expect(evaluated.result.summary.rulesEvaluated).toBe(0);
    expect(evaluated.decision.status).toBe("invalid_policy");
    expect(evaluated.decision.policy.invalidPath).toBe("contract.tools.forbiden");
    expect(evaluated.decision.execution.status).toBe("not_evaluated");
  });

  it("reports unreadable eval input without treating it as a policy violation", async () => {
    const evaluated = await evalTraceContract("/definitely/missing/trace.jsonl", {
      run: { allowedStatuses: ["ok"] },
    });

    expect(evaluated.result.status).toBe("error");
    expect(evaluated.result.diagnostics[0]?.code).toBe("AI_CHECK_TRACE_UNREADABLE");
    expect(evaluated.decision.status).toBe("unreadable_input");
  });

  it("validates strict eval policy before reporting an unreadable trace", async () => {
    const evaluated = await evalTraceContract(
      "/definitely/missing/trace.jsonl",
      { tools: { forbiden: ["searchDocs"] } } as never,
      { strict: true },
    );

    expect(evaluated.decision.status).toBe("invalid_policy");
    expect(evaluated.decision.policy.invalidPath).toBe("contract.tools.forbiden");
  });

  it("accepts a file: URL input on every platform", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-eval-url-"));
    try {
      const file = path.join(dir, "run.jsonl");
      const lines = [
        '{"schemaVersion":"0.1","event":"run_started","timestamp":1,"runId":"url-run","name":"url-run","startTime":1}',
        '{"schemaVersion":"0.1","event":"run_completed","timestamp":2,"runId":"url-run","status":"success","endTime":2,"durationMs":1}',
      ];
      await writeFile(file, lines.join("\n") + "\n", "utf8");

      const result = await evalRun(
        { trace: pathToFileURL(file) },
        { checks: [checks.maxDurationMs(2000)] },
      );

      // A file: URL must resolve to the same trace a plain path would; a
      // POSIX-only conversion produces an unreadable path and a diagnostic.
      expect(result.diagnostics).toEqual([]);
      expect(result.format).toBe("agent-inspect-v0.1-jsonl");
      expect(result.runId).toBe("url-run");
      expect(result.ok).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

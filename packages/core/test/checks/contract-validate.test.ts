import { describe, expect, it } from "vitest";

import {
  defineTraceContract,
  evaluateTraceContract,
} from "../../src/checks/contract.js";
import {
  parseTraceContractDeclaration,
  validateTraceContractDeclaration,
} from "../../src/checks/contract-validate.js";
import type { InspectNode, InspectRunTree } from "../../src/types/inspect-event.js";
import type { PersistedInspectEvent } from "../../src/types/persisted-inspect-event.js";
import type { TraceReadResult } from "../../src/readers/index.js";

function persisted(
  eventId: string,
  overrides: Partial<PersistedInspectEvent> = {},
): PersistedInspectEvent {
  return {
    schemaVersion: "0.2",
    eventId,
    runId: "run-validate",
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

function readWithRefund(): TraceReadResult {
  const events: PersistedInspectEvent[] = [
    persisted("tool-refund", {
      kind: "TOOL",
      name: "tool:write_refund",
      attributes: { toolName: "write_refund" },
      timestamp: "2026-07-11T00:00:01.000Z",
      startedAt: "2026-07-11T00:00:01.000Z",
      endedAt: "2026-07-11T00:00:02.000Z",
    }),
  ];
  const children = events.map((event) => node(event));
  const run: InspectRunTree = {
    runId: "run-validate",
    name: "refund",
    status: "ok",
    children,
    metadata: {
      totalEvents: children.length,
      confidenceBreakdown: {
        explicit: children.length,
        correlated: 0,
        heuristic: 0,
        unknown: 0,
      },
      kinds: {
        RUN: 0,
        AGENT: 0,
        LLM: 0,
        TOOL: children.length,
        CHAIN: 0,
        RETRIEVER: 0,
        DECISION: 0,
        RESULT: 0,
        ERROR: 0,
        LOGIC: 0,
        LOG: 0,
        OUTCOME: 0,
      },
    },
  };
  return {
    format: "agent-inspect-jsonl",
    events,
    runs: [run],
    warnings: [],
    unsupportedFields: [],
    sourceFiles: [],
  };
}

const TABLE: Array<{
  name: string;
  input: unknown;
  ok: boolean;
  path?: string;
  code?: string;
  hasEffect?: boolean;
}> = [
  {
    name: "valid forbidden tools",
    input: { tools: { forbidden: ["write_refund"] } },
    ok: true,
    hasEffect: true,
  },
  {
    name: "misspelled tools.forbiden",
    input: { tools: { forbiden: ["write_refund"] } },
    ok: false,
    path: "contract.tools.forbiden",
    code: "unknown_key",
  },
  {
    name: "mixed valid forbidden plus misspelled forbiden",
    input: { tools: { forbidden: ["write_refund"], forbiden: ["search_docs"] } },
    ok: false,
    path: "contract.tools.forbiden",
    code: "unknown_key",
  },
  {
    name: "empty declaration has no effect",
    input: {},
    ok: true,
    hasEffect: false,
  },
  {
    name: "scope-only declaration has no effect",
    input: { scope: { runId: "r1" } },
    ok: true,
    hasEffect: false,
  },
  {
    name: "duplicate alternative ids",
    input: {
      alternatives: {
        anyOf: [
          { id: "a", contract: { tools: { required: ["search"] } } },
          { id: "a", contract: { tools: { required: ["lookup"] } } },
        ],
      },
    },
    ok: false,
    path: "contract.alternatives.anyOf[1].id",
    code: "duplicate_id",
  },
  {
    name: "bad argument operator",
    input: {
      tools: {
        arguments: [{ tool: "search", path: "/q", operator: "matches" }],
      },
    },
    ok: false,
    path: "contract.tools.arguments[0].operator",
    code: "invalid_value",
  },
  {
    name: "invalid version key",
    input: { version: "1.0", tools: { forbidden: ["write_refund"] } },
    ok: false,
    path: "contract.version",
    code: "unknown_key",
  },
  {
    name: "unresolved JSON pointer",
    input: {
      tools: {
        arguments: [{ tool: "search", path: "q", operator: "exists" }],
      },
    },
    ok: false,
    path: "contract.tools.arguments[0].path",
    code: "invalid_value",
  },
  {
    name: "malformed nested order rule",
    input: {
      tools: {
        orderRules: [{ before: "search" }],
      },
    },
    ok: false,
    path: "contract.tools.orderRules[0].after",
    code: "invalid_value",
  },
  {
    name: "malformed alternative beside a valid winning branch",
    input: {
      alternatives: {
        anyOf: [
          { id: "win", contract: { tools: { required: ["search"] } } },
          { id: "bad", contract: { tools: { forbiden: ["write_refund"] } } },
        ],
      },
    },
    ok: false,
    path: "contract.alternatives.anyOf[1].contract.tools.forbiden",
    code: "unknown_key",
  },
];

describe("validateTraceContractDeclaration", () => {
  it.each(TABLE)("$name", ({ input, ok, path, code, hasEffect }) => {
    const result = validateTraceContractDeclaration(input);
    expect(result.ok).toBe(ok);
    if (hasEffect !== undefined) expect(result.hasEffect).toBe(hasEffect);
    if (!ok) {
      expect(result.issues[0]?.path).toBe(path);
      expect(result.issues[0]?.code).toBe(code);
    }
  });

  it("retains legacy behavior only when strict is explicitly false", () => {
    const input = { tools: { forbiden: ["write_refund"] } } as never;
    expect(() => defineTraceContract(input)).toThrow(/contract\.tools\.forbiden/);
    const contract = defineTraceContract(input, { strict: false });
    const result = evaluateTraceContract({ read: readWithRefund() }, contract, { strict: false });
    expect(result.status).toBe("pass");
    expect(evaluateTraceContract({ read: readWithRefund() }, contract).status).toBe("error");
  });

  it("rejects misspelled keys when defineTraceContract is strict", () => {
    expect(() =>
      defineTraceContract(
        { tools: { forbiden: ["write_refund"] } } as never,
        { strict: true },
      ),
    ).toThrow(/contract\.tools\.forbiden/);
  });

  it("does not evaluate a strict invalid policy", () => {
    const contract = defineTraceContract({
      tools: { forbidden: ["search_docs"], forbiden: ["write_refund"] },
    } as never, { strict: false });
    const result = evaluateTraceContract({ read: readWithRefund() }, contract, {
      strict: true,
    });
    expect(result.status).toBe("error");
    expect(result.summary.rulesEvaluated).toBe(0);
    expect(result.diagnostics[0]?.code).toBe("AI_CHECK_CONFIG_UNKNOWN_KEY");
    expect(result.diagnostics[0]?.message).toMatch(/contract\.tools\.forbiden/);
  });

  it("treats an explicit empty declaration as invalid under strict mode", () => {
    expect(() => defineTraceContract({}, { strict: true })).toThrow(
      /no effective rules/,
    );
    const result = evaluateTraceContract(
      { read: readWithRefund() },
      {},
      { strict: true },
    );
    expect(result.status).toBe("error");
    expect(result.diagnostics[0]?.code).toBe("AI_CHECK_CONFIG_NO_EFFECTIVE_RULES");
  });

  it("fails a malformed alternative beside a valid winning branch under strict mode", () => {
    expect(() =>
      defineTraceContract(
        {
          alternatives: {
            anyOf: [
              { id: "win", contract: { tools: { required: ["write_refund"] } } },
              { id: "bad", contract: { tools: { forbiden: ["search_docs"] } } },
            ],
          },
        } as never,
        { strict: true },
      ),
    ).toThrow(/alternatives\.anyOf\[1\]\.contract\.tools\.forbiden/);
  });

  it("parseTraceContractDeclaration preserves CLI unknown-key messages", () => {
    expect(() =>
      parseTraceContractDeclaration({ tools: { forbiden: ["write_refund"] } }),
    ).toThrow(/Unknown check config key "contract\.tools\.forbiden"/);
  });
});

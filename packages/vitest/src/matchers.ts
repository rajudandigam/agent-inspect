/**
 * Experimental Vitest matchers for AgentInspect TraceFacts / TraceContract.
 *
 * @experimental Part of the v6.13 TraceFacts train.
 */

import {
  buildTraceFacts,
  decideTraceContract,
  defineTraceContract,
  evaluateTraceContract,
  type TraceCheckInput,
  type TraceContractInput,
} from "agent-inspect/checks";

type TraceLike =
  | TraceCheckInput
  | { readonly events: TraceCheckInput["read"]["events"] }
  | TraceCheckInput["read"]["events"];

function eventsFrom(trace: TraceLike): TraceCheckInput["read"]["events"] {
  if (Array.isArray(trace)) return trace;
  if ("read" in trace && trace.read?.events) return trace.read.events;
  if ("events" in trace && Array.isArray(trace.events)) return trace.events;
  return [];
}

function inputFrom(trace: TraceLike): TraceCheckInput | undefined {
  if (!Array.isArray(trace) && "read" in trace && trace.read) {
    return trace as TraceCheckInput;
  }
  return undefined;
}

export interface AgentInspectVitestMatchers<R = unknown> {
  toPassTraceContract(
    contract: TraceContractInput,
    options?: { strict?: boolean },
  ): R;
  toHaveRequiredTool(toolName: string): R;
}

export const agentInspectVitestMatchers = {
  toPassTraceContract(
    received: TraceLike,
    contract: TraceContractInput,
    options?: { strict?: boolean },
  ) {
    const input = inputFrom(received);
    if (!input) {
      return {
        pass: false,
        message: () =>
          "toPassTraceContract expects TraceCheckInput ({ read }) so evaluateTraceContract can run.",
      };
    }
    const strict = options?.strict !== false;
    try {
      const defined = defineTraceContract(contract, { strict });
      const result = evaluateTraceContract(input, defined, { strict });
      const decision = decideTraceContract({
        contract,
        result,
        mode: strict ? "strict" : "legacy",
      });
      return {
        pass: result.status === "pass",
        decision,
        message: () =>
          result.status === "pass"
            ? "expected trace contract to fail"
            : result.status === "error"
              ? `expected trace contract to pass; diagnostics=${JSON.stringify(
                  result.diagnostics.map((item) => item.message),
                )}`
              : `expected trace contract to pass; findings=${JSON.stringify(
                  result.findings.filter((f) => f.status === "fail").map((f) => f.ruleId),
                )}`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        pass: false,
        message: () => `expected trace contract to pass; diagnostics=${JSON.stringify([message])}`,
      };
    }
  },
  toHaveRequiredTool(received: TraceLike, toolName: string) {
    const facts = buildTraceFacts(eventsFrom(received));
    const pass = facts.toolsByName.has(toolName);
    return {
      pass,
      message: () =>
        pass
          ? `expected tool ${toolName} to be absent`
          : `expected required tool ${toolName}; found=${JSON.stringify([
              ...facts.toolsByName.keys(),
            ])}`,
    };
  },
};

export type { TraceContractInput };

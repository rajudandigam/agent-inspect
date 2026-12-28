import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import {
  compareTraceContractModes,
  decideTraceContract,
  defineTraceContract,
  evaluateTraceContract,
  evaluateTraceContractDecision,
  evaluateTraceContractRead,
  formatTraceContractDecisionReport,
  runTraceChecks,
  validateTraceContractDeclaration,
  type TraceContractInput,
} from "agent-inspect/checks";
import { resolveSerializableTraceContract } from "agent-inspect/advanced";
import { openTraceFile } from "agent-inspect/readers";
import { evalRun, evalTraceContract } from "@agent-inspect/eval";

import { agentInspectJestMatchers } from "../../jest/src/matchers.js";
import { agentInspectVitestMatchers } from "../../vitest/src/matchers.js";
import { checkCommand } from "../src/check.js";

interface MigrationCase {
  id: string;
  events: unknown[];
  contract: TraceContractInput;
}

interface Baseline {
  legacy: ReturnType<typeof evaluateTraceContractDecision>;
  strict: ReturnType<typeof evaluateTraceContractDecision>;
  cli: { exit: number; output: unknown };
}

const fixtureDir = path.resolve(__dirname, "../../core/test/fixtures/v7-migration");
const cases = JSON.parse(readFileSync(path.join(fixtureDir, "cases.json"), "utf8")) as MigrationCase[];
const baseline = JSON.parse(
  readFileSync(path.join(fixtureDir, "baseline-6.34.0.json"), "utf8"),
) as Record<string, Baseline>;
const directory = mkdtempSync(path.join(tmpdir(), "agent-inspect-v7-migration-"));

const expected: Record<string, { status: string; reason?: string; cli: number }> = {
  "valid-0.1": { status: "satisfied", cli: 0 },
  "valid-0.2": { status: "satisfied", cli: 0 },
  "valid-1.0": { status: "satisfied", cli: 0 },
  typo: { status: "invalid_policy", reason: "unknown_key", cli: 2 },
  "corrected-forbidden": { status: "violated", reason: "tool.usage", cli: 1 },
  empty: { status: "invalid_policy", reason: "empty_policy", cli: 2 },
  "no-effect": { status: "invalid_policy", reason: "empty_policy", cli: 2 },
  "missing-observation": { status: "violated", reason: "contract.observation.required", cli: 1 },
  "presence-only": { status: "satisfied", cli: 0 },
  "failed-observation": { status: "violated", reason: "outcome.status", cli: 1 },
  "unavailable-argument": { status: "violated", reason: "contract.tool.arguments.0", cli: 1 },
  "available-argument": { status: "satisfied", cli: 0 },
  "partial-trace": { status: "insufficient_evidence", reason: "coverage_incomplete", cli: 1 },
  "failed-retry": { status: "violated", reason: "outcome.status", cli: 1 },
  "ambiguous-prerequisite": {
    status: "insufficient_evidence",
    reason: "ambiguous_prerequisite",
    cli: 1,
  },
  alternatives: { status: "satisfied", cli: 0 },
};

afterEach(() => {
  process.exitCode = 0;
  vi.restoreAllMocks();
});
afterAll(() => rmSync(directory, { recursive: true, force: true }));

async function open(id: string) {
  const item = cases.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Missing migration fixture: ${id}`);
  const trace = path.join(directory, `${id}.jsonl`);
  const config = path.join(directory, `${id}.json`);
  const bytes = item.events.map((event) => JSON.stringify(event)).join("\n") + "\n";
  writeFileSync(trace, bytes);
  writeFileSync(config, JSON.stringify({ contract: item.contract }));
  const read = await openTraceFile(trace);
  return { item, trace, config, bytes, read };
}

describe("7.0 strict defaults against published 6.34.0", () => {
  it("contains every migration case", () => {
    expect(cases.map((item) => item.id).sort()).toEqual(Object.keys(expected).sort());
    expect(Object.keys(baseline).sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(cases.map((item) => item.id))("%s matches the strict preview across surfaces", async (id) => {
    const { item, trace, config, bytes, read } = await open(id);
    const previous = baseline[id]!;
    const want = expected[id]!;
    const original = JSON.stringify(item.contract);
    const actual = evaluateTraceContractDecision({ read }, item.contract);

    expect(actual.decision.status).toBe(want.status);
    expect(actual.decision.mode).toBe("strict");
    expect(actual.decision.firstMismatch?.reasonCode).toBe(want.reason);
    expect(actual).toEqual(previous.strict);
    expect(evaluateTraceContractDecision({ read }, item.contract, { strict: true })).toEqual(actual);
    expect(evaluateTraceContractDecision({ read }, item.contract, { strict: false })).toEqual(
      previous.legacy,
    );
    expect(await evalTraceContract(read, item.contract)).toEqual(actual);
    expect(await evalTraceContract(read, item.contract, { strict: false })).toEqual(previous.legacy);

    if (want.status === "invalid_policy") {
      expect(() => defineTraceContract(item.contract)).toThrow(TypeError);
      expect(actual.result.summary.rulesEvaluated).toBe(0);
    } else {
      expect(() => defineTraceContract(item.contract)).not.toThrow();
    }
    const direct = evaluateTraceContract({ read }, item.contract, { strict: true });
    expect(evaluateTraceContract({ read }, item.contract)).toEqual(direct);
    expect(evaluateTraceContractRead(read, item.contract)).toEqual(direct);
    expect(direct.status).toBe(previous.strict.result.status);
    if (want.status === "invalid_policy") {
      expect(direct.diagnostics[0]?.code).toBe(
        want.reason === "unknown_key"
          ? "AI_CHECK_CONFIG_UNKNOWN_KEY"
          : "AI_CHECK_CONFIG_NO_EFFECTIVE_RULES",
      );
    } else {
      expect(direct).toEqual(previous.strict.result);
    }

    for (const matchers of [agentInspectVitestMatchers, agentInspectJestMatchers]) {
      const matched = matchers.toPassTraceContract({ read }, item.contract);
      expect(matched.pass).toBe(want.status === "satisfied");
      const legacy = matchers.toPassTraceContract({ read }, item.contract, { strict: false });
      expect(legacy.pass).toBe(previous.legacy.result.status === "pass");
      if (want.status !== "invalid_policy") {
        expect(matched.decision).toEqual(previous.strict.decision);
      }
    }

    const output: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      output.push(args.map(String).join(" "));
    });
    process.exitCode = 0;
    try {
      await checkCommand(trace, { json: true, config });
      expect(process.exitCode ?? 0).toBe(want.cli);
      expect(JSON.parse(output.join("\n"))).toEqual(previous.cli.output);
    } finally {
      spy.mockRestore();
    }

    expect(formatTraceContractDecisionReport(actual.decision)).toBe(
      formatTraceContractDecisionReport(previous.strict.decision),
    );
    expect(JSON.stringify(item.contract)).toBe(original);
    expect(readFileSync(trace, "utf8")).toBe(bytes);
  });

  it("distinguishes an omitted policy from an empty declaration", async () => {
    const { read } = await open("valid-1.0");
    expect(decideTraceContract({}).policy.status).toBe("omitted");
    expect(decideTraceContract({}).status).toBe("not_evaluated");
    expect(decideTraceContract({ contract: {} }).status).toBe("invalid_policy");
    const report = await evalRun(read);
    expect(report.ok).toBe(true);
    expect(runTraceChecks({ read }, { rules: [] }).diagnostics[0]?.code).toBe(
      "AI_CHECK_NO_RULES_EVALUATED",
    );
  });

  it("cannot recover keys discarded by legacy normalization", async () => {
    const { item, read } = await open("typo");
    expect(validateTraceContractDeclaration(item.contract).issues[0]?.path).toBe(
      "contract.tools.forbiden",
    );
    const raw = {
      tools: { required: ["write_refund"] },
      forbiddenTools: ["write_refund"],
    } as TraceContractInput;
    const normalized = defineTraceContract(raw, { strict: false });
    expect(normalized).toEqual({ tools: { required: ["write_refund"] } });
    // The normalized object no longer contains the original top-level key.
    expect(evaluateTraceContractRead(read, normalized).status).toBe("pass");
    expect(evaluateTraceContractRead(read, raw).diagnostics[0]?.code).toBe(
      "AI_CHECK_CONFIG_UNKNOWN_KEY",
    );
    expect(evaluateTraceContractRead(read, item.contract).diagnostics[0]?.code).toBe(
      "AI_CHECK_CONFIG_UNKNOWN_KEY",
    );
    const comparison = compareTraceContractModes({ read }, item.contract);
    expect(comparison.legacy.status).toBe("satisfied");
    expect(comparison.strict.status).toBe("invalid_policy");
  });

  it("preserves Evidence canonicalization and corrects invalid policies", async () => {
    const { read } = await open("valid-1.0");
    expect(resolveSerializableTraceContract({})).toEqual({});
    expect(
      resolveSerializableTraceContract({ tools: { requiredTools: ["write_refund"] } }),
    ).toEqual({ tools: { required: ["write_refund"] } });
    expect(
      evaluateTraceContractRead(read, { tools: { required: ["write_refund"] } }).status,
    ).toBe("pass");
    const alternatives = await open("alternatives");
    const result = evaluateTraceContractRead(alternatives.read, alternatives.item.contract);
    expect(
      result.findings.find((finding) => finding.ruleId === "contract.alternatives.anyOf")?.actual,
    ).toEqual({ satisfied: ["second"], failed: ["first"] });
  });
});

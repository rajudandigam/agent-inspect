import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import {
  evaluateTraceContractDecision,
  formatTraceContractDecisionReport,
  type TraceContractDecision,
} from "agent-inspect/checks";
import { openTraceFile } from "agent-inspect/readers";

import { agentInspectJestMatchers } from "../../jest/src/matchers.js";
import { agentInspectVitestMatchers } from "../../vitest/src/matchers.js";
import {
  corpusJsonl,
  prerequisiteCorpus,
  repairCorpusCase,
} from "../../core/test/fixtures/prerequisite-corpus.js";
import { checkCommand } from "../src/check.js";

const directory = mkdtempSync(path.join(tmpdir(), "agent-inspect-prerequisite-parity-"));

afterEach(() => {
  process.exitCode = 0;
  vi.restoreAllMocks();
});
afterAll(() => rmSync(directory, { recursive: true, force: true }));

async function cli(trace: string, config: string) {
  const output: string[] = [];
  const spy = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    output.push(args.map(String).join(" "));
  });
  process.exitCode = 0;
  try {
    await checkCommand(trace, { json: true, config });
    return {
      exitCode: process.exitCode ?? 0,
      decision: (JSON.parse(output.join("\n")) as { decision: TraceContractDecision }).decision,
    };
  } finally {
    spy.mockRestore();
  }
}

describe("prerequisite decisions across CLI, matchers, and reports", () => {
  it.each(prerequisiteCorpus())("$id agrees on every surface", async (item) => {
    const trace = path.join(directory, `${item.id}.jsonl`);
    const config = path.join(directory, `${item.id}.json`);
    writeFileSync(trace, corpusJsonl(item.events));
    writeFileSync(config, JSON.stringify({ contract: item.contract }));

    const read = await openTraceFile(trace);
    const { decision } = evaluateTraceContractDecision(
      { read },
      item.contract,
      { strict: true },
    );
    expect(decision.status).toBe(item.expected.status);

    const command = await cli(trace, config);
    expect(command.decision).toEqual(decision);
    expect(command.exitCode).toBe(item.expected.status === "satisfied" ? 0 : 1);

    for (const matchers of [agentInspectVitestMatchers, agentInspectJestMatchers]) {
      const matched = matchers.toPassTraceContract({ read }, item.contract, { strict: true });
      expect(matched.pass).toBe(item.expected.status === "satisfied");
      expect(matched.decision).toEqual(decision);
    }

    const report = formatTraceContractDecisionReport(decision);
    expect(report).toContain(`<h1>Decision: ${item.expected.status}</h1>`);
    for (const reason of item.expected.reasons) {
      expect(report).toContain(`<code>${reason}</code>`);
    }

    if (item.expected.status !== "satisfied") {
      writeFileSync(trace, corpusJsonl(repairCorpusCase(item)));
      const repairedRead = await openTraceFile(trace);
      const repaired = evaluateTraceContractDecision(
        { read: repairedRead },
        item.contract,
        { strict: true },
      ).decision;
      expect(repaired.status).toBe("satisfied");
      expect(await cli(trace, config)).toEqual({ exitCode: 0, decision: repaired });
      for (const matchers of [agentInspectVitestMatchers, agentInspectJestMatchers]) {
        const matched = matchers.toPassTraceContract(
          { read: repairedRead },
          item.contract,
          { strict: true },
        );
        expect(matched.pass).toBe(true);
        expect(matched.decision).toEqual(repaired);
      }
      expect(formatTraceContractDecisionReport(repaired)).toContain(
        "<h1>Decision: satisfied</h1>",
      );
    }
  });
});

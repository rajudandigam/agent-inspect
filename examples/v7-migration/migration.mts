import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  compareTraceContractModes,
  defineTraceContract,
  evaluateTraceContractDecision,
  formatTraceContractDecisionReport,
  type TraceContractInput,
} from "agent-inspect/checks";
import { openTraceFile } from "agent-inspect/readers";
import { evalTraceContract } from "@agent-inspect/eval";
import { agentInspectJestMatchers } from "@agent-inspect/jest";
import { agentInspectVitestMatchers } from "@agent-inspect/vitest";

const root = process.cwd();
const manifestPath = path.join(root, "node_modules", "agent-inspect", "package.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  version: string;
  bin: Record<string, string>;
};
const strictDefault = Number(manifest.version.split(".")[0]) >= 7;
const cli = path.join(path.dirname(manifestPath), manifest.bin["agent-inspect"]!);
const policy = JSON.parse(readFileSync(path.join(root, "data", "policy.json"), "utf8")) as {
  contract: TraceContractInput;
};

for (const schema of ["0.1", "0.2", "1.0"]) {
  test(`saved schema ${schema}: valid, invalid, and corrected policies`, async () => {
    const trace = path.join(root, "data", `trace-${schema}.jsonl`);
    const before = readFileSync(trace);
    const read = await openTraceFile(trace);
    const valid = evaluateTraceContractDecision({ read }, policy.contract);
    assert.equal(valid.decision.status, "satisfied");
    assert.equal(valid.decision.mode, strictDefault ? "strict" : "legacy");
    assert.deepEqual(defineTraceContract(policy.contract), policy.contract);
    assert.deepEqual(await evalTraceContract(read, policy.contract), valid);

    const typo = JSON.parse(
      '{"tools":{"required":["write_refund"],"forbiden":["write_refund"]}}',
    ) as TraceContractInput;
    const invalid = evaluateTraceContractDecision({ read }, typo);
    assert.equal(invalid.decision.status, strictDefault ? "invalid_policy" : "satisfied");
    if (strictDefault) {
      assert.equal(invalid.decision.firstMismatch?.reasonCode, "unknown_key");
      assert.equal(invalid.result.summary.rulesEvaluated, 0);
      assert.throws(() => defineTraceContract(typo), /contract\.tools\.forbiden/);
    }
    assert.equal(
      evaluateTraceContractDecision({ read }, typo, { strict: false }).decision.status,
      "satisfied",
    );
    assert.equal(compareTraceContractModes({ read }, typo).changed, true);

    const corrected: TraceContractInput = {
      tools: { required: ["write_refund"], forbidden: ["write_refund"] },
    };
    assert.equal(
      evaluateTraceContractDecision({ read }, corrected).decision.status,
      "violated",
    );
    assert.equal(
      evaluateTraceContractDecision({ read }, {}).decision.status,
      strictDefault ? "invalid_policy" : "satisfied",
    );

    for (const matcher of [agentInspectJestMatchers, agentInspectVitestMatchers]) {
      assert.equal(matcher.toPassTraceContract({ read }, policy.contract).pass, true);
      assert.equal(matcher.toPassTraceContract({ read }, typo).pass, !strictDefault);
      assert.equal(matcher.toPassTraceContract({ read }, corrected).pass, false);
    }

    const temporary = mkdtempSync(path.join(tmpdir(), "agent-inspect-migration-"));
    try {
      const configs: Array<[TraceContractInput, number]> = [
        [policy.contract, 0],
        [corrected, 1],
        [typo, 2],
        [{}, 2],
      ];
      for (const [contract, exit] of configs) {
        const config = path.join(temporary, "policy.json");
        writeFileSync(config, JSON.stringify({ contract }));
        const result = spawnSync(
          process.execPath,
          [cli, "check", trace, "--config", config, "--json"],
          { encoding: "utf8" },
        );
        assert.equal(result.status, exit, result.stdout + result.stderr);
      }
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }

    mkdirSync(path.join(root, "output"), { recursive: true });
    const report = formatTraceContractDecisionReport(invalid.decision);
    writeFileSync(path.join(root, "output", `report-${schema}.html`), report);
    assert.ok(report.includes(`<h1>Decision: ${invalid.decision.status}</h1>`));
    assert.deepEqual(readFileSync(trace), before);
  });
}

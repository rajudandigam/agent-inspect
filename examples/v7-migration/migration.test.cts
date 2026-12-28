import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import { test } from "node:test";
import {
  evaluateTraceContractDecision,
  type TraceContractInput,
} from "agent-inspect/checks";
import { openTraceFile } from "agent-inspect/readers";

test("CommonJS consumer reads saved traces and applies the installed default", async () => {
  const root = process.cwd();
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "node_modules", "agent-inspect", "package.json"), "utf8"),
  ) as { version: string };
  const policy = JSON.parse(
    fs.readFileSync(path.join(root, "data", "policy.json"), "utf8"),
  ) as { contract: TraceContractInput };
  for (const schema of ["0.1", "0.2", "1.0"]) {
    const read = await openTraceFile(path.join(root, "data", `trace-${schema}.jsonl`));
    assert.equal(
      evaluateTraceContractDecision({ read }, policy.contract).decision.status,
      "satisfied",
    );
    assert.equal(
      evaluateTraceContractDecision({ read }, {}).decision.status,
      Number(manifest.version.split(".")[0]) >= 7 ? "invalid_policy" : "satisfied",
    );
  }
});

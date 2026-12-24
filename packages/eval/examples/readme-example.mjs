#!/usr/bin/env node
import { readdir } from "node:fs/promises";
import path from "node:path";

import { inspectRun, step } from "agent-inspect";
import { checks, evalRun } from "@agent-inspect/eval";

const missingLookup = process.argv.includes("--missing-lookup");
const traceDir = process.env.AGENT_INSPECT_TRACE_DIR;
if (traceDir === undefined || traceDir.trim() === "") {
  throw new Error("Set AGENT_INSPECT_TRACE_DIR to an empty local directory.");
}

await inspectRun(
  "lookup-agent",
  async () => {
    if (!missingLookup) {
      await step.tool("lookup", async () => ({ id: "doc-1" }));
    }
    return "ok";
  },
  { silent: true, traceDir },
);

const traceFiles = (await readdir(traceDir)).filter((name) => name.endsWith(".jsonl"));
if (traceFiles.length !== 1 || traceFiles[0] === undefined) {
  throw new Error(`Expected one trace file, found ${traceFiles.length}.`);
}

const result = await evalRun(path.join(traceDir, traceFiles[0]), {
  checks: [checks.requireSuccess(), checks.requiredTools(["tool:lookup"])],
});

console.log(
  JSON.stringify({
    ok: result.ok,
    status: result.status,
    findings: result.findings.map((finding) => finding.ruleId),
  }),
);

if (!result.ok) {
  process.exitCode = 1;
}

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { inspectRun, step } from "agent-inspect";
import { openTrace } from "agent-inspect/readers";
import {
  agentInspectVitestMatchers,
  createAgentInspectVitestReporter,
} from "@agent-inspect/vitest";

const artifactDir = process.env.AGENT_INSPECT_ARTIFACT_DIR;
const traceDir = process.env.AGENT_INSPECT_TRACE_DIR;
if (artifactDir === undefined || traceDir === undefined) {
  throw new Error("Set AGENT_INSPECT_ARTIFACT_DIR and AGENT_INSPECT_TRACE_DIR.");
}

await mkdir(traceDir, { recursive: true });
await inspectRun(
  "matcher-agent",
  async () => {
    await step.tool("lookup", async () => ({ id: "doc-1" }));
    return "ok";
  },
  { silent: true, traceDir },
);

const { readdir } = await import("node:fs/promises");
const traceFiles = (await readdir(traceDir)).filter((name) => name.endsWith(".jsonl"));
const traceFile = traceFiles[0];
if (traceFile === undefined) {
  throw new Error("Expected a local trace file.");
}
const tracePath = path.join(traceDir, traceFile);
const read = await openTrace({ type: "file", path: tracePath }, { format: "agent-inspect-jsonl" });

const present = agentInspectVitestMatchers.toHaveRequiredTool({ read }, "lookup");
const missing = agentInspectVitestMatchers.toHaveRequiredTool({ read }, "charge_card");

const reporter = createAgentInspectVitestReporter({
  artifactDir,
  resolveTrace: (test) => {
    const name = typeof test === "object" && test !== null && "name" in test ? String(test.name) : "";
    return name === "missing lookup" ? { runId: read.runs[0]?.runId, tracePath } : undefined;
  },
});

await reporter.onTestCaseResult({
  id: "examples/agent.test.ts > missing lookup",
  name: "missing lookup",
  result: { state: "fail" },
});
await reporter.onTestCaseResult({
  id: "examples/agent.test.ts > passing lookup",
  name: "passing lookup",
  result: { state: "pass" },
});
await reporter.onFinished();

const artifacts = reporter.getArtifacts();
const failed = artifacts.filter((artifact) => artifact.status === "failed");
console.log(
  JSON.stringify({
    matcherPass: present.pass,
    matcherFail: missing.pass,
    failedArtifacts: failed.map((artifact) => artifact.testId),
    artifactCount: artifacts.length,
  }),
);

if (!present.pass || missing.pass || failed.length !== 1 || artifacts.length !== 1) {
  process.exitCode = 1;
}

await writeFile(path.join(artifactDir, "readme-example.json"), `${JSON.stringify({ ok: process.exitCode !== 1 })}\n`);

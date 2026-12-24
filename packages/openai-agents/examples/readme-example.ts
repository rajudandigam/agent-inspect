import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { agentInspectProcessor } from "@agent-inspect/openai-agents";

const traceDir = process.env.AGENT_INSPECT_TRACE_DIR;
if (traceDir === undefined || traceDir.trim() === "") {
  throw new Error("Set AGENT_INSPECT_TRACE_DIR to an empty local directory.");
}

const existingProcessor = {
  localOnly: true,
  starts: 0,
  async onTraceStart() {
    this.starts += 1;
  },
};

const processor = agentInspectProcessor({
  traceDir,
  capture: "metadata-only",
  workflowName: "readme-openai-agents",
});

const trace = {
  type: "trace" as const,
  traceId: "trace_readme_openai_1",
  name: "readme-workflow",
  groupId: "group-readme",
  metadata: {},
};

const okSpan = {
  type: "trace.span" as const,
  traceId: trace.traceId,
  spanId: "span_agent_ok",
  parentId: null,
  startedAt: "2026-06-26T00:00:00.000Z",
  endedAt: "2026-06-26T00:00:00.025Z",
  error: null,
  spanData: { type: "agent" as const, name: "LookupAgent", tools: ["lookup"], handoffs: [], output_type: "text" },
};

const errorSpan = {
  ...okSpan,
  spanId: "span_agent_error",
  error: { message: "tool failed" },
};

await existingProcessor.onTraceStart();
await processor.onTraceStart(trace as never);
await processor.onSpanStart(okSpan as never);
await processor.onSpanEnd(okSpan as never);
await processor.onSpanStart(errorSpan as never);
await processor.onSpanEnd(errorSpan as never);
await processor.onTraceEnd(trace as never);
await processor.forceFlush();

const files = (await readdir(traceDir)).filter((name) => name.endsWith(".jsonl"));
const contents = files.length === 1 && files[0] !== undefined
  ? await readFile(path.join(traceDir, files[0]), "utf8")
  : "";

console.log(
  JSON.stringify({
    localOnly: processor.localOnly,
    installMode: processor.installMode,
    existingStarts: existingProcessor.starts,
    files: files.length,
    wroteError: contents.includes("tool failed") || contents.includes("\"status\":\"error\""),
    diagnostics: processor.getDiagnostics().writeFailures,
  }),
);

await processor.shutdown();

if (!processor.localOnly || existingProcessor.starts !== 1 || files.length !== 1) {
  process.exitCode = 1;
}

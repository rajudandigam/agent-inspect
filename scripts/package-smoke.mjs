/**
 * Install the packed tarball into a temp dir and verify ESM import + local bin CLI.
 * Uses only Node built-ins. Run from repo root: pnpm run pack:smoke
 */
import { execSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const keep = process.env.AGENT_INSPECT_KEEP_SMOKE_DIR === "true";
const expectedVersion = JSON.parse(
  readFileSync(path.join(root, "package.json"), "utf8"),
).version;
const tscBin = path.join(root, "node_modules", "typescript", "bin", "tsc");

const optionalPackageChecks = [
  {
    dir: "packages/ai-sdk",
    name: "@agent-inspect/ai-sdk",
    peerDependencies: { ai: "^6.0.111 || ^7.0.0" },
    installPeers: ["ai@6.0.210"],
    esm: `
      import { agentInspect } from "@agent-inspect/ai-sdk";
      const integration = agentInspect({ capture: "preview" });
      const diagnostics = integration.getDiagnostics();
      if (diagnostics.lifecycleWarnings !== 0) throw new Error("unexpected preview lifecycle warning");
      if (diagnostics.capture.capture !== "preview") throw new Error("preview capture not enabled");
    `,
    cjs: `
      const { agentInspect } = require("@agent-inspect/ai-sdk");
      const integration = agentInspect({ capture: "preview" });
      const diagnostics = integration.getDiagnostics();
      if (diagnostics.lifecycleWarnings !== 0) throw new Error("unexpected preview lifecycle warning");
      if (diagnostics.capture.capture !== "preview") throw new Error("preview capture not enabled");
    `,
    ts: `
      import { agentInspect, type AgentInspectAiSdkOptions } from "@agent-inspect/ai-sdk";
      const options: AgentInspectAiSdkOptions = { capture: "metadata-only" };
      agentInspect(options).getDiagnostics();
    `,
  },
  {
    dir: "packages/langchain",
    name: "@agent-inspect/langchain",
    peerDependencies: { "@langchain/core": "^1.0.0" },
    installPeers: ["@langchain/core@1.0.0"],
    esm: `
      import { extractModelName, safePreview } from "@agent-inspect/langchain";
      if (extractModelName({ model: "fixture-model" }) !== "fixture-model") throw new Error("model extraction failed");
      if (safePreview({ ok: true }, 20) === undefined) throw new Error("preview failed");
    `,
    cjs: `
      const { extractModelName, safePreview } = require("@agent-inspect/langchain");
      if (extractModelName({ model: "fixture-model" }) !== "fixture-model") throw new Error("model extraction failed");
      if (safePreview({ ok: true }, 20) === undefined) throw new Error("preview failed");
    `,
    ts: `
      import { AgentInspectCallback, type AgentInspectCallbackOptions } from "@agent-inspect/langchain";
      const options: AgentInspectCallbackOptions = { runName: "packed-langchain-smoke" };
      new AgentInspectCallback(options).getEvents();
    `,
  },
  {
    dir: "packages/tui",
    name: "@agent-inspect/tui",
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { countTreeSteps, mapInputToAction } from "@agent-inspect/tui";
      if (mapInputToAction("q") !== "quit") throw new Error("keymap failed");
      if (countTreeSteps([]) !== 0) throw new Error("tree count failed");
    `,
    cjs: `
      const { countTreeSteps, mapInputToAction } = require("@agent-inspect/tui");
      if (mapInputToAction("q") !== "quit") throw new Error("keymap failed");
      if (countTreeSteps([]) !== 0) throw new Error("tree count failed");
    `,
    ts: `
      import { mapInputToAction, type TuiAction } from "@agent-inspect/tui";
      const action: TuiAction = mapInputToAction("q");
      if (action !== "quit") throw new Error("keymap failed");
    `,
  },
  {
    dir: "packages/vitest",
    name: "@agent-inspect/vitest",
    peerDependencies: { vitest: "^2.1.0 || ^3.2.6 || ^4.1.12 || ^5.1.2" },
    installPeers: ["vitest@3.2.7"],
    esm: `
      import { createAgentInspectVitestReporter } from "@agent-inspect/vitest";
      const reporter = createAgentInspectVitestReporter({ retainSuccessful: 1 });
      if (typeof reporter.onTestCaseResult !== "function") throw new Error("reporter hook missing");
      if (reporter.getArtifacts().length !== 0) throw new Error("unexpected artifacts");
    `,
    cjs: `
      const { createAgentInspectVitestReporter } = require("@agent-inspect/vitest");
      const reporter = createAgentInspectVitestReporter({ retainSuccessful: 1 });
      if (typeof reporter.onTestCaseResult !== "function") throw new Error("reporter hook missing");
      if (reporter.getArtifacts().length !== 0) throw new Error("unexpected artifacts");
    `,
    ts: `
      import { createAgentInspectVitestReporter, type AgentInspectVitestReporterOptions } from "@agent-inspect/vitest";
      const options: AgentInspectVitestReporterOptions = { retainSuccessful: 1 };
      createAgentInspectVitestReporter(options).getDiagnostics();
    `,
  },
  {
    dir: "packages/jest",
    name: "@agent-inspect/jest",
    peerDependencies: { jest: "^29.0.0 || ^30.0.0" },
    installPeers: ["jest@30.2.0"],
    esm: `
      import { createAgentInspectJestReporter } from "@agent-inspect/jest";
      const reporter = createAgentInspectJestReporter({ retainSuccessful: 1 });
      if (typeof reporter.onTestResult !== "function") throw new Error("reporter hook missing");
      if (reporter.getArtifacts().length !== 0) throw new Error("unexpected artifacts");
    `,
    cjs: `
      const { createAgentInspectJestReporter } = require("@agent-inspect/jest");
      const reporter = createAgentInspectJestReporter({ retainSuccessful: 1 });
      if (typeof reporter.onTestResult !== "function") throw new Error("reporter hook missing");
      if (reporter.getArtifacts().length !== 0) throw new Error("unexpected artifacts");
    `,
    ts: `
      import { createAgentInspectJestReporter, type AgentInspectJestReporterOptions } from "@agent-inspect/jest";
      const options: AgentInspectJestReporterOptions = { retainSuccessful: 1 };
      createAgentInspectJestReporter(options).getDiagnostics();
    `,
  },
  {
    dir: "packages/openai-agents",
    name: "@agent-inspect/openai-agents",
    peerDependencies: { "@openai/agents": "^0.12.0" },
    installPeers: ["@openai/agents@^0.12.0"],
    esm: `
      import { agentInspectProcessor } from "@agent-inspect/openai-agents";
      const processor = agentInspectProcessor();
      if (processor.installMode !== "setTraceProcessors") throw new Error("install mode failed");
      if (!processor.localOnly) throw new Error("local-only flag failed");
    `,
    cjs: `
      const { agentInspectProcessor } = require("@agent-inspect/openai-agents");
      const processor = agentInspectProcessor();
      if (processor.installMode !== "setTraceProcessors") throw new Error("install mode failed");
      if (!processor.localOnly) throw new Error("local-only flag failed");
    `,
    ts: `
      import { agentInspectProcessor, type AgentInspectOpenAiAgentsOptions } from "@agent-inspect/openai-agents";
      const options: AgentInspectOpenAiAgentsOptions = { capture: "metadata-only" };
      agentInspectProcessor(options).getDiagnostics();
    `,
  },
  {
    dir: "packages/redact",
    name: "@agent-inspect/redact",
    peerDependencies: {},
    installPeers: [],
    requiresAgentInspectDependency: false,
    esm: `
      import { redact } from "@agent-inspect/redact";
      const result = redact({ token: "secret", ok: true });
      if (result.value.token !== "[REDACTED]") throw new Error("redaction failed");
      if (result.findings.length !== 1) throw new Error("finding missing");
    `,
    cjs: `
      const { redact } = require("@agent-inspect/redact");
      const result = redact({ token: "secret", ok: true });
      if (result.value.token !== "[REDACTED]") throw new Error("redaction failed");
      if (result.findings.length !== 1) throw new Error("finding missing");
    `,
    ts: `
      import { redact, type RedactionFinding, type RedactionProfile } from "@agent-inspect/redact";
      const profile: RedactionProfile = "share";
      const result = redact({ correlationId: "corr" }, { profile });
      const finding: RedactionFinding | undefined = result.findings[0];
      if (!finding || finding.detector !== "key.correlationid") throw new Error("finding type failed");
    `,
  },
  {
    dir: "packages/eval",
    name: "@agent-inspect/eval",
    bundledWorkspaceDirs: ["packages/redact", "packages/guardrails", "packages/circuit"],
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { checks, evalRun, renderEvalMarkdown } from "@agent-inspect/eval";
      const read = {
        format: "agent-inspect-jsonl",
        runs: [{
          runId: "run-smoke",
          status: "ok",
          children: [],
          metadata: {
            totalEvents: 0,
            confidenceBreakdown: { explicit: 0, correlated: 0, heuristic: 0, unknown: 0 },
            kinds: { RUN: 0, AGENT: 0, LLM: 0, TOOL: 0, CHAIN: 0, RETRIEVER: 0, DECISION: 0, RESULT: 0, ERROR: 0, LOGIC: 0, LOG: 0, OUTCOME: 0 }
          }
        }],
        events: [],
        warnings: [],
        unsupportedFields: [],
        sourceFiles: []
      };
      const result = await evalRun(read, { checks: [checks.requireSuccess()] });
      if (!result.ok) throw new Error("eval failed");
      if (!renderEvalMarkdown(result).includes("Status: pass")) throw new Error("markdown failed");
    `,
    cjs: `
      const { checks, evalRun, renderEvalMarkdown } = require("@agent-inspect/eval");
      const read = {
        format: "agent-inspect-jsonl",
        runs: [{
          runId: "run-smoke",
          status: "ok",
          children: [],
          metadata: {
            totalEvents: 0,
            confidenceBreakdown: { explicit: 0, correlated: 0, heuristic: 0, unknown: 0 },
            kinds: { RUN: 0, AGENT: 0, LLM: 0, TOOL: 0, CHAIN: 0, RETRIEVER: 0, DECISION: 0, RESULT: 0, ERROR: 0, LOGIC: 0, LOG: 0, OUTCOME: 0 }
          }
        }],
        events: [],
        warnings: [],
        unsupportedFields: [],
        sourceFiles: []
      };
      (async () => {
        const result = await evalRun(read, { checks: [checks.requireSuccess()] });
        if (!result.ok) throw new Error("eval failed");
        if (!renderEvalMarkdown(result).includes("Status: pass")) throw new Error("markdown failed");
      })();
    `,
    ts: `
      import { checks, evalRun, type EvalRunResult } from "@agent-inspect/eval";
      const result: Promise<EvalRunResult> = evalRun({
        format: "agent-inspect-jsonl",
        runs: [{
          runId: "run-smoke",
          status: "ok",
          children: [],
          metadata: {
            totalEvents: 0,
            confidenceBreakdown: { explicit: 0, correlated: 0, heuristic: 0, unknown: 0 },
            kinds: { RUN: 0, AGENT: 0, LLM: 0, TOOL: 0, CHAIN: 0, RETRIEVER: 0, DECISION: 0, RESULT: 0, ERROR: 0, LOGIC: 0, LOG: 0, OUTCOME: 0 }
          }
        }],
        events: [],
        warnings: [],
        unsupportedFields: [],
        sourceFiles: []
      }, { checks: [checks.requireSuccess()] });
      void result;
    `,
  },
  {
    dir: "packages/mcp",
    name: "@agent-inspect/mcp",
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { wrapMcpClient, summarizeMcpValue } from "@agent-inspect/mcp";
      const summary = summarizeMcpValue({ ok: true });
      if (!summary.includes("ok")) throw new Error("summarize failed");
      const client = wrapMcpClient({
        async callTool() { return { content: [] }; },
      });
      if (typeof client.callTool !== "function") throw new Error("wrap failed");
    `,
    cjs: `
      const { wrapMcpClient, summarizeMcpValue } = require("@agent-inspect/mcp");
      const summary = summarizeMcpValue({ ok: true });
      if (!summary.includes("ok")) throw new Error("summarize failed");
      const client = wrapMcpClient({
        async callTool() { return { content: [] }; },
      });
      if (typeof client.callTool !== "function") throw new Error("wrap failed");
    `,
    ts: `
      import { wrapMcpClient, type McpClientLike } from "@agent-inspect/mcp";
      const client: McpClientLike = wrapMcpClient({
        async callTool() { return { content: [] }; },
      });
      void client;
    `,
  },
  {
    dir: "packages/guardrails",
    name: "@agent-inspect/guardrails",
    requiresAgentInspectDependency: false,
    bundledWorkspaceDirs: ["packages/redact"],
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { runGuardrails } from "@agent-inspect/guardrails";
      const result = runGuardrails({ text: "hello" }, {
        rules: ["guardrail.banned-phrase"],
        bannedPhrase: { phrases: ["blocked"] },
      });
      if (!result.ok) throw new Error("unexpected fail");
    `,
    cjs: `
      const { runGuardrails } = require("@agent-inspect/guardrails");
      const result = runGuardrails({ text: "hello" }, {
        rules: ["guardrail.banned-phrase"],
        bannedPhrase: { phrases: ["blocked"] },
      });
      if (!result.ok) throw new Error("unexpected fail");
    `,
    ts: `
      import { runGuardrails, type GuardrailRunResult } from "@agent-inspect/guardrails";
      const result: GuardrailRunResult = runGuardrails({ text: "hello" });
      void result;
    `,
  },
  {
    dir: "packages/circuit",
    name: "@agent-inspect/circuit",
    requiresAgentInspectDependency: false,
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { runCircuits } from "@agent-inspect/circuit";
      const result = runCircuits([], { rules: [] });
      if (!result.ok) throw new Error("unexpected fail");
    `,
    cjs: `
      const { runCircuits } = require("@agent-inspect/circuit");
      const result = runCircuits([], { rules: [] });
      if (!result.ok) throw new Error("unexpected fail");
    `,
    ts: `
      import { runCircuits, type CircuitRunResult } from "@agent-inspect/circuit";
      const result: CircuitRunResult = runCircuits([]);
      void result;
    `,
  },
  {
    dir: "packages/viewer",
    name: "@agent-inspect/viewer",
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { createViewerServer } from "@agent-inspect/viewer";
      const server = createViewerServer({ port: 0 });
      if (typeof server.listen !== "function") throw new Error("server missing");
    `,
    cjs: `
      const { createViewerServer } = require("@agent-inspect/viewer");
      const server = createViewerServer({ port: 0 });
      if (typeof server.listen !== "function") throw new Error("server missing");
    `,
    ts: `
      import { createViewerServer, type ViewerServerOptions } from "@agent-inspect/viewer";
      const options: ViewerServerOptions = { port: 7337 };
      void createViewerServer(options);
    `,
  },
  {
    dir: "packages/studio",
    name: "@agent-inspect/studio",
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { createStudioServer } from "@agent-inspect/studio";
      const server = createStudioServer({ port: 0 });
      if (typeof server.listen !== "function") throw new Error("server missing");
    `,
    cjs: `
      const { createStudioServer } = require("@agent-inspect/studio");
      const server = createStudioServer({ port: 0 });
      if (typeof server.listen !== "function") throw new Error("server missing");
    `,
    ts: `
      import { createStudioServer, type StudioServerOptions } from "@agent-inspect/studio";
      const options: StudioServerOptions = { port: 7340 };
      void createStudioServer(options);
    `,
  },
  {
    dir: "packages/mcp-server",
    name: "@agent-inspect/mcp-server",
    bundledWorkspaceDirs: ["packages/redact"],
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { spawnSync } from "node:child_process";
      import { createRequire } from "node:module";
      import path from "node:path";
      import {
        READ_ONLY_TOOLS,
        createMcpServerContext,
      } from "@agent-inspect/mcp-server";
      const names = READ_ONLY_TOOLS.map((tool) => tool.name);
      for (const required of [
        "list_recent_runs",
        "get_first_causal_failure",
        "create_share_checked_evidence",
        "list_traces",
      ]) {
        if (!names.includes(required)) throw new Error("missing tool " + required);
      }
      const context = createMcpServerContext({ traceDir: "." });
      if (context.redactionProfile !== "share") throw new Error("expected share redaction");
      const require = createRequire(import.meta.url);
      const main = require.resolve("@agent-inspect/mcp-server");
      const bin = path.join(path.dirname(main), "..", "bin", "agent-inspect-mcp-server.cjs");
      const help = spawnSync(process.execPath, [bin, "--help"], { encoding: "utf8" });
      if (help.status !== 0 || !String(help.stdout).includes("--dir")) {
        throw new Error("packed mcp-server bin --help failed");
      }
    `,
    cjs: `
      const { spawnSync } = require("node:child_process");
      const path = require("node:path");
      const {
        READ_ONLY_TOOLS,
        createMcpServerContext,
      } = require("@agent-inspect/mcp-server");
      const names = READ_ONLY_TOOLS.map((tool) => tool.name);
      if (!names.includes("get_first_causal_failure")) throw new Error("missing flagship tool");
      const context = createMcpServerContext({ traceDir: "." });
      void context;
      const main = require.resolve("@agent-inspect/mcp-server");
      const bin = path.join(path.dirname(main), "..", "bin", "agent-inspect-mcp-server.cjs");
      const help = spawnSync(process.execPath, [bin, "--help"], { encoding: "utf8" });
      if (help.status !== 0 || !String(help.stdout || "").includes("--dir")) {
        throw new Error("bin help failed");
      }
    `,
    ts: `
      import { READ_ONLY_TOOLS, createMcpServerContext } from "@agent-inspect/mcp-server";
      const context = createMcpServerContext({ traceDir: "." });
      void READ_ONLY_TOOLS;
      void context;
    `,
  },
  {
    dir: "packages/adapter-sdk",
    name: "@agent-inspect/adapter-sdk",
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { runPrivacyChecklist, createAdapterFixtureSkeleton } from "@agent-inspect/adapter-sdk";
      const privacy = runPrivacyChecklist();
      const skeleton = createAdapterFixtureSkeleton("smoke");
      if (!privacy.ok && privacy.items.length === 0) throw new Error("unexpected");
      void skeleton;
    `,
    cjs: `
      const { runPrivacyChecklist, createAdapterFixtureSkeleton } = require("@agent-inspect/adapter-sdk");
      const privacy = runPrivacyChecklist();
      const skeleton = createAdapterFixtureSkeleton("smoke");
      if (!privacy.ok && privacy.items.length === 0) throw new Error("unexpected");
      void skeleton;
    `,
    ts: `
      import { runPrivacyChecklist, createAdapterFixtureSkeleton } from "@agent-inspect/adapter-sdk";
      const privacy = runPrivacyChecklist();
      void createAdapterFixtureSkeleton("smoke");
      void privacy;
    `,
  },
  {
    dir: "packages/harness",
    name: "@agent-inspect/harness",
    peerDependencies: {},
    installPeers: [],
    esm: `
      import { createFixtureRunner, defineTarget } from "@agent-inspect/harness";
      const runner = createFixtureRunner({
        targets: {
          echo: defineTarget({
            resolve: () => () => "ok",
            invoke: (target) => target(),
          }),
        },
      });
      if (runner.listTargets().length !== 1) throw new Error("expected one target");
    `,
    cjs: `
      const { createFixtureRunner, defineTarget } = require("@agent-inspect/harness");
      const runner = createFixtureRunner({
        targets: {
          echo: defineTarget({
            resolve: () => () => "ok",
            invoke: (target) => target(),
          }),
        },
      });
      if (runner.listTargets().length !== 1) throw new Error("expected one target");
    `,
    ts: `
      import { createFixtureRunner, defineTarget } from "@agent-inspect/harness";
      const runner = createFixtureRunner({
        targets: {
          echo: defineTarget({
            resolve: () => () => "ok",
            invoke: (target) => target(),
          }),
        },
      });
      void runner.listTargets();
    `,
  },
  {
    dir: "packages/index-sqlite",
    name: "@agent-inspect/index-sqlite",
    peerDependencies: {},
    installPeers: [],
    // better-sqlite3 needs its install script to fetch/build the native
    // binding; the global install stays --ignore-scripts and only this dep
    // is rebuilt afterward.
    rebuildNativeDeps: ["better-sqlite3"],
    esm: `
      import { mkdtempSync, writeFileSync, existsSync, rmSync } from "node:fs";
      import os from "node:os";
      import path from "node:path";
      import {
        buildIndex,
        cleanIndex,
        indexStatus,
        queryRuns,
        resolveIndexDbPath,
        INDEX_DB_FILENAME,
      } from "@agent-inspect/index-sqlite";

      const traceDir = mkdtempSync(path.join(os.tmpdir(), "agent-inspect-sqlite-smoke-"));
      try {
        writeFileSync(
          path.join(traceDir, "smoke-run.jsonl"),
          [
            '{"schemaVersion":"0.1","event":"run_started","timestamp":1700000000000,"runId":"smoke-run","name":"smoke-run","startTime":1700000000000}',
            '{"schemaVersion":"0.1","event":"step_started","timestamp":1700000000010,"runId":"smoke-run","stepId":"s1","name":"tool:probe","type":"tool","startTime":1700000000010}',
            '{"schemaVersion":"0.1","event":"step_completed","timestamp":1700000000060,"runId":"smoke-run","stepId":"s1","status":"success","endTime":1700000000060,"durationMs":50}',
            '{"schemaVersion":"0.1","event":"run_completed","timestamp":1700000000100,"runId":"smoke-run","status":"success","endTime":1700000000100,"durationMs":100}',
          ].join("\\n") + "\\n",
        );

        const built = await buildIndex({ traceDir });
        if (built.runs !== 1 || built.steps < 1) throw new Error("buildIndex counts wrong");
        const dbPath = resolveIndexDbPath(traceDir);
        if (!dbPath.endsWith(INDEX_DB_FILENAME)) throw new Error("db path wrong");
        const status = indexStatus(dbPath);
        if (!status.exists || !status.healthy || status.runs !== 1) throw new Error("status wrong");
        const runs = queryRuns(dbPath, { status: "success" });
        if (runs.length !== 1 || runs[0].runId !== "smoke-run") throw new Error("query wrong");
        await cleanIndex(dbPath);
        if (existsSync(dbPath)) throw new Error("cleanIndex left db behind");
      } finally {
        rmSync(traceDir, { recursive: true, force: true });
      }
    `,
    cjs: `
      const { mkdtempSync, writeFileSync, existsSync, rmSync } = require("node:fs");
      const os = require("node:os");
      const path = require("node:path");
      const {
        buildIndex,
        cleanIndex,
        indexStatus,
        queryRuns,
        resolveIndexDbPath,
        INDEX_DB_FILENAME,
      } = require("@agent-inspect/index-sqlite");

      (async () => {
        const traceDir = mkdtempSync(path.join(os.tmpdir(), "agent-inspect-sqlite-smoke-cjs-"));
        try {
          writeFileSync(
            path.join(traceDir, "smoke-run.jsonl"),
            [
              '{"schemaVersion":"0.1","event":"run_started","timestamp":1700000000000,"runId":"smoke-run","name":"smoke-run","startTime":1700000000000}',
              '{"schemaVersion":"0.1","event":"run_completed","timestamp":1700000000100,"runId":"smoke-run","status":"success","endTime":1700000000100,"durationMs":100}',
            ].join("\\n") + "\\n",
          );

          const built = await buildIndex({ traceDir });
          if (built.runs !== 1) throw new Error("buildIndex counts wrong");
          const dbPath = resolveIndexDbPath(traceDir);
          const runs = queryRuns(dbPath, { name: "smoke" });
          if (runs.length !== 1) throw new Error("query wrong");
          if (!indexStatus(dbPath).healthy) throw new Error("status wrong");
          await cleanIndex(dbPath);
          if (existsSync(dbPath)) throw new Error("cleanIndex left db behind");
        } finally {
          rmSync(traceDir, { recursive: true, force: true });
        }
      })().catch((error) => {
        console.error(error);
        process.exit(1);
      });
    `,
    ts: `
      import {
        buildIndex,
        queryRuns,
        indexStatus,
        isIndexStale,
        INDEX_SCHEMA_VERSION,
        type BuildIndexOptions,
        type BuildIndexResult,
        type IndexedRun,
        type IndexStatus,
        type RunQuery,
      } from "@agent-inspect/index-sqlite";

      const options: BuildIndexOptions = { traceDir: ".agent-inspect", maxRuns: 10 };
      const result: Promise<BuildIndexResult> = buildIndex(options);
      void result;
      const query: RunQuery = { status: "success", tool: "probe", limit: 5 };
      const runs: IndexedRun[] = queryRuns("trace-index.sqlite", query);
      void runs;
      const status: IndexStatus = indexStatus("trace-index.sqlite");
      void status;
      const stale: boolean = isIndexStale("trace-index.sqlite", 0);
      void stale;
      const version: "1" = INDEX_SCHEMA_VERSION;
      void version;
    `,
  },
];

function assertHelp(label, stdout, stderr, status) {
  const combined = `${stdout}\n${stderr}`;
  if (status !== 0 && status != null) {
    console.error(`[pack:smoke] ${label} exit ${status}\n${combined}`);
    process.exit(1);
  }
  // Core CLI commands shipped in the main tarball (no LangChain).
  for (const needle of [
    "agent-inspect",
    "list",
    "view",
    "clean",
    "logs",
    "tail",
    "export",
    "diff",
    "migrate",
  ]) {
    if (!combined.includes(needle)) {
      console.error(
        `[pack:smoke] ${label}: expected stdout to contain "${needle}"\n${combined}`,
      );
      process.exit(1);
    }
  }
}

process.chdir(root);

function parsePackedFilename(output) {
  const trimmed = output.trim();
  if (!trimmed) return undefined;

  // Prefer npm pack --json payloads even when warnings share the stream.
  const arrayStart = trimmed.indexOf("[");
  const objectStart = trimmed.indexOf("{");
  const jsonStart =
    arrayStart === -1
      ? objectStart
      : objectStart === -1
        ? arrayStart
        : Math.min(arrayStart, objectStart);
  if (jsonStart !== -1) {
    const jsonCandidate = trimmed.slice(jsonStart);
    const arrayEnd = jsonCandidate.lastIndexOf("]");
    const objectEnd = jsonCandidate.lastIndexOf("}");
    const jsonEnd = Math.max(arrayEnd, objectEnd);
    if (jsonEnd !== -1) {
      try {
        const parsed = JSON.parse(jsonCandidate.slice(0, jsonEnd + 1));
        if (Array.isArray(parsed)) return parsed[0]?.filename;
        if (typeof parsed === "object" && parsed) {
          if ("filename" in parsed && typeof parsed.filename === "string") {
            return parsed.filename;
          }
          for (const val of Object.values(parsed)) {
            if (
              val &&
              typeof val === "object" &&
              "filename" in val &&
              typeof val.filename === "string"
            ) {
              return val.filename;
            }
          }
        }
      } catch {
        // Fall through to line parsing.
      }
    }
  }

  return trimmed
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^["']|["',]+$/g, ""))
    .filter((l) => l.endsWith(".tgz"))
    .at(-1);
}

function fail(label, detail) {
  console.error(`[pack:smoke] ${label}`);
  if (detail) console.error(detail);
  process.exit(1);
}

// npm/pnpm and .bin entries are cmd shims on Windows and can only be spawned
// through a shell; real executables (node.exe) spawn directly so paths with
// spaces stay intact. Whitespace-bearing args are quoted for shell mode.
function spawnCli(cmd, args, opts = {}) {
  const useShell =
    process.platform === "win32" && !cmd.toLowerCase().endsWith(".exe");
  const safeArgs = useShell
    ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg))
    : args;
  return spawnSync(cmd, safeArgs, { encoding: "utf8", shell: useShell, ...opts });
}

function run(label, cmd, args, opts = {}) {
  const result = spawnCli(cmd, args, opts);
  if (result.status !== 0) {
    fail(label, `${result.stdout || ""}\n${result.stderr || ""}`.trim());
  }
  return result;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function getConcreteRootExports(manifest) {
  if (
    !manifest.exports ||
    typeof manifest.exports !== "object" ||
    Array.isArray(manifest.exports)
  ) {
    fail("packed root manifest has no exports object");
  }

  const concrete = [];
  const patterns = [];
  for (const [exportKey, conditions] of Object.entries(manifest.exports)) {
    if (exportKey !== "." && !exportKey.startsWith("./")) continue;
    if (exportKey.includes("*")) {
      patterns.push(exportKey);
      continue;
    }
    concrete.push({ exportKey, conditions });
  }

  if (!concrete.some(({ exportKey }) => exportKey === ".")) {
    fail("packed root manifest is missing the root export");
  }
  if (patterns.length > 0) {
    console.log(
      `[pack:smoke] excluding pattern exports from concrete root-subpath smoke: ${patterns.join(", ")}`,
    );
  }

  return concrete;
}

function rootExportSpecifier(exportKey) {
  return exportKey === "."
    ? "agent-inspect"
    : `agent-inspect/${exportKey.slice(2)}`;
}

function assertPackedRootExportTargets(packageDir, concreteExports) {
  for (const { exportKey, conditions } of concreteExports) {
    if (
      !conditions ||
      typeof conditions !== "object" ||
      Array.isArray(conditions)
    ) {
      fail(`packed root export ${exportKey} has invalid conditions`);
    }

    for (const moduleFormat of ["import", "require"]) {
      const targets = conditions[moduleFormat];
      if (!targets || typeof targets !== "object" || Array.isArray(targets)) {
        fail(`packed root export ${exportKey} is missing ${moduleFormat} conditions`);
      }

      for (const targetKind of ["default", "types"]) {
        const declaredTarget = targets[targetKind];
        if (
          typeof declaredTarget !== "string" ||
          !declaredTarget.startsWith("./")
        ) {
          fail(
            `packed root export ${exportKey} has invalid ${moduleFormat}.${targetKind} target`,
            String(declaredTarget),
          );
        }

        const targetPath = path.resolve(packageDir, declaredTarget);
        const relativeTarget = path.relative(packageDir, targetPath);
        if (
          relativeTarget.startsWith("..") ||
          path.isAbsolute(relativeTarget) ||
          !existsSync(targetPath)
        ) {
          fail(
            `packed root export ${exportKey} has missing ${moduleFormat}.${targetKind} target`,
            declaredTarget,
          );
        }
      }
    }
  }
}

function createRootSubpathSmokeSource(moduleFormat, specifiers) {
  const formatLabel = moduleFormat === "esm" ? "ESM" : "CJS";
  const loadExpression =
    moduleFormat === "esm" ? "await import(specifier)" : "require(specifier)";

  return `
const specifiers = ${JSON.stringify(specifiers)};
const failures = [];
let passed = 0;

for (const specifier of specifiers) {
  try {
    const loaded = ${loadExpression};
    if (!loaded || (typeof loaded !== "object" && typeof loaded !== "function")) {
      throw new Error("unexpected module value");
    }
    passed += 1;
  } catch (error) {
    failures.push({
      specifier,
      reason: String(error?.stack ?? error),
    });
  }
}

if (failures.length > 0) {
  console.error("[pack:smoke] root public subpaths ${formatLabel} FAILED (" + passed + "/" + specifiers.length + ")");
  for (const failure of failures) {
    console.error("\\n- " + failure.specifier + "\\n  " + failure.reason);
  }
  process.exit(1);
}
`;
}

function smokeRootSubpaths(moduleFormat, consumerDir, specifiers) {
  const formatLabel = moduleFormat === "esm" ? "ESM" : "CJS";
  const args =
    moduleFormat === "esm"
      ? [
          "--input-type=module",
          "-e",
          createRootSubpathSmokeSource(moduleFormat, specifiers),
        ]
      : ["-e", createRootSubpathSmokeSource(moduleFormat, specifiers)];
  const result = spawnSync(process.execPath, args, {
    cwd: consumerDir,
    encoding: "utf8",
  });

  if (result.status !== 0) {
    console.error(result.stdout || "");
    console.error(result.stderr || result.error || "");
    process.exit(1);
  }

  console.log(
    `[pack:smoke] root public subpaths ${formatLabel} OK (${specifiers.length}/${specifiers.length}): ${specifiers.map((specifier) => specifier.slice("agent-inspect/".length)).join(", ")}`,
  );
}

function readPackedPackageJson(tgzPath) {
  const result = run("read packed package.json", "tar", [
    "-xOf",
    tgzPath,
    "package/package.json",
  ]);
  return JSON.parse(result.stdout);
}

function assertNoWorkspaceProtocol(packageName, manifest) {
  for (const field of [
    "dependencies",
    "peerDependencies",
    "optionalDependencies",
    "devDependencies",
  ]) {
    const deps = manifest[field];
    if (!deps || typeof deps !== "object") continue;
    for (const [name, version] of Object.entries(deps)) {
      if (typeof version === "string" && version.startsWith("workspace:")) {
        fail(`${packageName} packed manifest still contains workspace dependency`, `${field}.${name}: ${version}`);
      }
    }
  }
}

function assertOptionalPackedManifest(check, manifest) {
  if (manifest.name !== check.name) {
    fail(`${check.name} packed manifest name mismatch`, manifest.name);
  }
  if (manifest.version !== expectedVersion) {
    fail(`${check.name} packed manifest version mismatch`, manifest.version);
  }
  assertNoWorkspaceProtocol(check.name, manifest);

  if (check.requiresAgentInspectDependency !== false && manifest.dependencies?.["agent-inspect"] !== expectedVersion) {
    fail(
      `${check.name} packed manifest did not rewrite agent-inspect workspace dependency`,
      JSON.stringify(manifest.dependencies ?? {}, null, 2),
    );
  }

  for (const [peerName, peerRange] of Object.entries(check.peerDependencies)) {
    if (manifest.peerDependencies?.[peerName] !== peerRange) {
      fail(
        `${check.name} peer dependency mismatch for ${peerName}`,
        JSON.stringify(manifest.peerDependencies ?? {}, null, 2),
      );
    }
    if (manifest.dependencies?.[peerName] !== undefined) {
      fail(`${check.name} peer dependency leaked into dependencies`, peerName);
    }
  }
}

function packWorkspacePackage(check, tarballDir) {
  const packageDir = path.join(root, check.dir);
  const packProc = run(
    `${check.name} pnpm pack`,
    "pnpm",
    ["--dir", packageDir, "pack", "--pack-destination", tarballDir],
    {
      env: {
        ...process.env,
        npm_config_json: "false",
        NPM_CONFIG_JSON: "false",
      },
    },
  );
  const packOut = `${packProc.stdout || ""}\n${packProc.stderr || ""}`.trim();
  const tgzName = parsePackedFilename(packOut);
  if (!tgzName || !tgzName.endsWith(".tgz")) {
    fail(`${check.name} could not parse .tgz name from pnpm pack`, packOut);
  }
  const tgzPath = path.isAbsolute(tgzName) ? tgzName : path.join(tarballDir, tgzName);
  if (!existsSync(tgzPath)) {
    fail(`${check.name} tarball missing`, tgzPath);
  }
  return tgzPath;
}

function npmInstall(label, cwd, packages) {
  run(label, "npm", ["install", "--ignore-scripts", ...packages], {
    cwd,
    stdio: "inherit",
  });
}

function writeConsumerPackageJson(dir, type = "module", allowScripts = []) {
  const pkg = { name: "agent-inspect-optional-smoke", private: true, type };
  if (Array.isArray(allowScripts) && allowScripts.length > 0) {
    pkg.allowScripts = Object.fromEntries(
      allowScripts.map((dep) => [dep, true]),
    );
    writeFileSync(
      path.join(dir, ".npmrc"),
      `allow-scripts=${allowScripts.join(",")}\n`,
    );
  }
  writeFileSync(
    path.join(dir, "package.json"),
    `${JSON.stringify(pkg, null, 2)}\n`,
  );
}

function runOptionalConsumer(check, installDir) {
  if (!check.esm.trim() || !check.cjs.trim() || !check.ts.trim()) {
    fail(`${check.name} optional package smoke is incomplete`);
  }

  writeFileSync(path.join(installDir, "esm-smoke.mjs"), check.esm);
  run(`${check.name} ESM import/runtime`, process.execPath, ["esm-smoke.mjs"], {
    cwd: installDir,
  });

  const cjsDir = path.join(installDir, "cjs-check");
  mkdirSync(cjsDir, { recursive: true });
  writeConsumerPackageJson(cjsDir, "commonjs");
  writeFileSync(path.join(cjsDir, "cjs-smoke.cjs"), check.cjs);
  run(`${check.name} CJS require/runtime`, process.execPath, ["cjs-smoke.cjs"], {
    cwd: cjsDir,
  });

  writeFileSync(
    path.join(installDir, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          module: "NodeNext",
          moduleResolution: "NodeNext",
          target: "ES2022",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ["types-smoke.ts"],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(path.join(installDir, "types-smoke.ts"), check.ts);
  run(`${check.name} TypeScript declarations`, process.execPath, [tscBin, "--project", "tsconfig.json"], {
    cwd: installDir,
  });
}

function smokeOptionalPackages(rootTgzPath, tmpRoot) {
  const tarballDir = path.join(tmpRoot, "optional-tarballs");
  mkdirSync(tarballDir, { recursive: true });
  const smoked = [];
  const skipped = [];
  const packedByDir = new Map();

  function packOptionalByDir(dir) {
    if (packedByDir.has(dir)) return packedByDir.get(dir);
    const depCheck = optionalPackageChecks.find((item) => item.dir === dir);
    if (!depCheck) {
      fail(`unknown bundled workspace package dir for pack:smoke: ${dir}`);
    }
    const tgzPath = packWorkspacePackage(depCheck, tarballDir);
    packedByDir.set(dir, tgzPath);
    return tgzPath;
  }

  for (const check of optionalPackageChecks) {
    const manifest = readJson(path.join(root, check.dir, "package.json"));
    if (manifest.private === true) {
      skipped.push(check.name);
      continue;
    }
    if (manifest.publishConfig?.access !== "public") {
      skipped.push(check.name);
      continue;
    }

    const optionalTgzPath = packWorkspacePackage(check, tarballDir);
    const packedManifest = readPackedPackageJson(optionalTgzPath);
    assertOptionalPackedManifest(check, packedManifest);

    const installDir = path.join(
      tmpRoot,
      `optional-${check.name.replace(/[@/]/g, "-")}`,
    );
    mkdirSync(installDir, { recursive: true });
    writeConsumerPackageJson(installDir, "module", check.rebuildNativeDeps);
    const bundledTarballs = (check.bundledWorkspaceDirs ?? []).map((dir) => packOptionalByDir(dir));
    npmInstall(`${check.name} clean install`, installDir, [
      rootTgzPath,
      optionalTgzPath,
      ...bundledTarballs,
      ...check.installPeers,
    ]);
    for (const nativeDep of check.rebuildNativeDeps ?? []) {
      // The clean install runs with --ignore-scripts; native deps that need
      // their install script (prebuild download/build) are rebuilt one by one.
      // npm 12+ allowScripts policy is satisfied via package.json allowScripts / .npmrc.
      run(`${check.name} rebuild ${nativeDep}`, "npm", ["rebuild", nativeDep], {
        cwd: installDir,
        stdio: "inherit",
      });
    }
    runOptionalConsumer(check, installDir);
    smoked.push(check.name);
  }

  if (smoked.length === 0) {
    fail("no public optional packages were smoked");
  }

  console.log(
    `[pack:smoke] optional packages OK: ${smoked.join(", ")}${skipped.length > 0 ? ` (skipped private/non-public: ${skipped.join(", ")})` : ""}`,
  );
}

// Prefer structured npm pack output over fragile --silent line parsing.
const packProc = spawnCli("npm", ["pack", "--json", "--ignore-scripts"], {
  cwd: root,
  env: {
    ...process.env,
    npm_config_json: "true",
    NPM_CONFIG_JSON: "true",
  },
});
// Prefer stdout for structured --json output; keep stderr only as a fallback.
const packOut = `${packProc.stdout || ""}`.trim() || `${packProc.stderr || ""}`.trim();
const tgzName = parsePackedFilename(packOut);

if (packProc.status !== 0 || !tgzName || !tgzName.endsWith(".tgz")) {
  console.error(
    "[pack:smoke] could not parse .tgz name from npm pack --json:\n",
    `${packProc.stdout || ""}\n${packProc.stderr || ""}`.trim(),
  );
  process.exit(1);
}

const tgzPath = path.join(root, tgzName);
if (!existsSync(tgzPath)) {
  console.error("[pack:smoke] tarball missing:", tgzPath);
  process.exit(1);
}

const tmpRoot = path.join(
  os.tmpdir(),
  `agent-inspect-pack-smoke-${Date.now()}-${Math.random().toString(16).slice(2)}`,
);
mkdirSync(tmpRoot, { recursive: true });

try {
  writeFileSync(
    path.join(tmpRoot, "package.json"),
    `${JSON.stringify({ name: "agent-inspect-smoke", private: true, type: "module" }, null, 2)}\n`,
  );

  execSync(`npm install "${tgzPath}"`, {
    cwd: tmpRoot,
    stdio: "inherit",
    encoding: "utf8",
  });

  const installedPackageDir = path.join(
    tmpRoot,
    "node_modules",
    "agent-inspect",
  );
  const installedManifest = readJson(
    path.join(installedPackageDir, "package.json"),
  );
  const concreteRootExports = getConcreteRootExports(installedManifest);
  assertPackedRootExportTargets(installedPackageDir, concreteRootExports);
  const rootSubpathSpecifiers = concreteRootExports
    .filter(({ exportKey }) => exportKey !== ".")
    .map(({ exportKey }) => rootExportSpecifier(exportKey));

  if (rootSubpathSpecifiers.length === 0) {
    fail("packed root manifest has no concrete public subpaths");
  }

  const esm = spawnSync(
    process.execPath,
    [
      "-e",
      "import('agent-inspect').then(m => { if (!m.inspectRun || !m.step || !m.maybeInspectRun || !m.observe) process.exit(1); })",
    ],
    { cwd: tmpRoot, encoding: "utf8" },
  );
  if (esm.status !== 0) {
    console.error("[pack:smoke] ESM import check failed:\n", esm.stderr || esm.stdout);
    process.exit(1);
  }
  smokeRootSubpaths("esm", tmpRoot, rootSubpathSpecifiers);

  const cjsDir = path.join(tmpRoot, "cjs-check");
  mkdirSync(cjsDir, { recursive: true });
  writeFileSync(
    path.join(cjsDir, "package.json"),
    `${JSON.stringify({ name: "agent-inspect-cjs-smoke", private: true, type: "commonjs" }, null, 2)}\n`,
  );
  const cjs = spawnSync(
    process.execPath,
    [
      "-e",
      "const m = require('agent-inspect'); if (!m.inspectRun || !m.step || !m.maybeInspectRun || !m.observe) process.exit(1);",
    ],
    { cwd: cjsDir, encoding: "utf8" },
  );
  if (cjs.status !== 0) {
    console.error("[pack:smoke] CJS require check failed:\n", cjs.stderr || cjs.stdout);
    process.exit(1);
  }
  smokeRootSubpaths("cjs", cjsDir, rootSubpathSpecifiers);

  // Packed CJS root + /advanced must share run context (guards call hasActiveContext from advanced).
  const cjsContext = spawnSync(
    process.execPath,
    [
      "-e",
      `
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const root = require("agent-inspect");
const advanced = require("agent-inspect/advanced");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-ctx-"));
let seen = false;
root.inspectRun({ name: "packed-context", dir, silent: true }, async () => {
  if (!advanced.hasActiveContext()) throw new Error("advanced.hasActiveContext false inside root inspectRun");
  if (advanced.getCurrentRunId() === undefined) throw new Error("advanced.getCurrentRunId missing");
  await root.step("guarded", async () => {
    if (!advanced.hasActiveContext()) throw new Error("advanced context lost in nested step");
    seen = true;
  });
}).then(() => {
  if (!seen) throw new Error("nested step did not run");
  if (advanced.hasActiveContext()) throw new Error("context leaked after run");
  // Separate inspectors stay isolated from the global ALS.
  const a = advanced.createInspector({ name: "iso-a", dir, silent: true });
  const b = advanced.createInspector({ name: "iso-b", dir, silent: true });
  return a.run("a", async () => {
    if (advanced.hasActiveContext()) throw new Error("inspector must not populate global hasActiveContext");
    return b.run("b", async () => "ok");
  });
}).then(() => {
  fs.rmSync(dir, { recursive: true, force: true });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
`,
    ],
    { cwd: cjsDir, encoding: "utf8" },
  );
  if (cjsContext.status !== 0) {
    console.error(
      "[pack:smoke] CJS root/advanced context identity check failed:\n",
      cjsContext.stderr || cjsContext.stdout,
    );
    process.exit(1);
  }

  const binPath = path.join(tmpRoot, "node_modules", ".bin", "agent-inspect");
  if (!existsSync(binPath)) {
    console.error("[pack:smoke] missing node_modules/.bin/agent-inspect");
    process.exit(1);
  }

  const binVersion = spawnCli(binPath, ["--version"], {
    cwd: tmpRoot,
  });
  if (
    binVersion.status !== 0 ||
    (binVersion.stdout ?? "").trim() !== expectedVersion
  ) {
    console.error(
      `[pack:smoke] CLI version mismatch: expected ${expectedVersion}, got ${(binVersion.stdout ?? "").trim() || "<empty>"}\n${binVersion.stderr ?? ""}`,
    );
    process.exit(1);
  }

  const binHelp = spawnCli(binPath, ["--help"], {
    cwd: tmpRoot,
  });
  assertHelp("./node_modules/.bin/agent-inspect --help", binHelp.stdout, binHelp.stderr, binHelp.status);

  // Prefer the already-installed local bin; also exercise npm exec / npx without
  // unconditional shell:true (Windows cmd shims still use spawnCli's win32 shell).
  const npmExec = spawnCli("npm", ["exec", "--", "agent-inspect", "--help"], {
    cwd: tmpRoot,
  });
  assertHelp("npm exec -- agent-inspect --help", npmExec.stdout, npmExec.stderr, npmExec.status);

  const npxNoInstall = spawnCli("npx", ["--no-install", "agent-inspect", "--help"], {
    cwd: tmpRoot,
  });
  assertHelp("npx --no-install agent-inspect --help", npxNoInstall.stdout, npxNoInstall.stderr, npxNoInstall.status);

  smokeOptionalPackages(tgzPath, tmpRoot);

  console.log(
    `[pack:smoke] OK: tarball install, root ESM import, root CJS require, ${rootSubpathSpecifiers.length} public root subpaths in ESM/CJS, CLI ${expectedVersion}, optional package installs, and local bin / npm exec / npx --no-install --help`,
  );
} finally {
  if (!keep) {
    rmSync(tmpRoot, { recursive: true, force: true });
    rmSync(tgzPath, { force: true });
  } else {
    console.log("[pack:smoke] kept:", tmpRoot, tgzPath);
  }
}

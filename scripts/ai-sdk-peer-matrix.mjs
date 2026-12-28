/**
 * Isolated AI SDK peer matrix for majors 6 and 7.
 * Packs the public root `agent-inspect` tarball, not private `@agent-inspect/core`.
 * Does not raise root Node engines. Run from repo root after build:
 *   node scripts/ai-sdk-peer-matrix.mjs
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const AI_SDK_MATRIX_PEERS = [
  { id: "ai-6.0.111", spec: "ai@6.0.111", major: 6, required: true, minNode: 20 },
  { id: "ai-6.0.210", spec: "ai@6.0.210", major: 6, required: true, minNode: 20 },
  { id: "ai-6.0.354", spec: "ai@6.0.354", major: 6, required: true, minNode: 20 },
  { id: "ai-7.0.0", spec: "ai@7.0.0", major: 7, required: true, minNode: 22 },
  { id: "ai-7.1.20", spec: "ai@7.1.20", major: 7, required: true, minNode: 22 },
  { id: "ai-7.1.21", spec: "ai@7.1.21", major: 7, required: true, minNode: 22 },
];

export function currentNodeMajor(version = process.versions.node) {
  return Number.parseInt(String(version).split(".")[0] ?? "0", 10);
}

export function evaluateAiSdkMatrix(rows, peers = AI_SDK_MATRIX_PEERS) {
  const required = peers.filter((peer) => peer.required);
  const failures = [];
  const seen = new Map();

  for (const row of rows) {
    seen.set(row.peer, (seen.get(row.peer) ?? 0) + 1);
  }

  for (const peer of required) {
    const count = seen.get(peer.id) ?? 0;
    if (count !== 1) {
      failures.push(
        `${peer.id}: expected exactly one result, got ${count}`,
      );
    }
  }

  for (const row of rows) {
    if (row.required && row.status !== "pass") {
      failures.push(`${row.peer}: required row status ${row.status}`);
    }
  }

  return {
    ok: failures.length === 0,
    failures,
  };
}

function fail(message, detail = "") {
  throw new Error(
    `[ai-sdk-peer-matrix] ${message}${detail ? `\n${detail}` : ""}`,
  );
}

function run(label, command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    ...options,
  });
  if (result.status !== 0) {
    fail(
      `${label} failed`,
      `${result.error?.message ?? ""}\n${result.stdout || ""}\n${result.stderr || ""}`.trim(),
    );
  }
  return result;
}

function packPackage(label, packageDir, tarballDir) {
  const before = new Set(readdirSync(tarballDir));
  run(
    label,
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
  const after = readdirSync(tarballDir).filter((name) => !before.has(name));
  if (after.length !== 1) {
    fail(`${label} expected one tarball`, after.join(", "));
  }
  return path.join(tarballDir, after[0]);
}

function sha512File(filePath) {
  return createHash("sha512").update(readFileSync(filePath)).digest("hex");
}

function writeConsumer(dir) {
  writeFileSync(
    path.join(dir, "package.json"),
    `${JSON.stringify(
      {
        name: "ai-sdk-peer-matrix-consumer",
        private: true,
        type: "module",
        dependencies: {},
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    path.join(dir, "types.ts"),
    `import type { generateText } from "ai";
import { agentInspect, type AgentInspectAiSdkOptions } from "@agent-inspect/ai-sdk";

const options: AgentInspectAiSdkOptions = { capture: "metadata-only" };
const integration = agentInspect(options);
void integration.flush();

type GenerateOptions = Parameters<typeof generateText>[0];
type TelemetryOf<T> = T extends unknown
  ? NonNullable<T[Extract<keyof T, "telemetry" | "experimental_telemetry">]>
  : never;
type IntegrationsOf<T> = T extends { integrations?: infer I } ? NonNullable<I> : never;
const integrations: IntegrationsOf<TelemetryOf<GenerateOptions>> = [integration];
void integrations;
`,
  );
  writeFileSync(
    path.join(dir, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          verbatimModuleSyntax: true,
        },
        include: ["types.ts"],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    path.join(dir, "smoke.mjs"),
    `import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join, sep } from "node:path";
import { generateText, streamText, tool, jsonSchema, stepCountIs, APICallError } from "ai";
import { agentInspect } from "@agent-inspect/ai-sdk";
import { memoryWriter } from "agent-inspect/writers";

const require = createRequire(import.meta.url);
const aiPkg = require("ai/package.json");
if ("ai@" + aiPkg.version !== process.env.AGENT_INSPECT_AI_SDK_SPEC) {
  throw new Error("installed unexpected AI SDK version " + aiPkg.version);
}
const major = Number.parseInt(String(aiPkg.version).split(".")[0] ?? "0", 10);
const testApi = await import("ai/test");
const MockLanguageModel =
  major >= 7 ? testApi.MockLanguageModelV4 : testApi.MockLanguageModelV3;
if (typeof MockLanguageModel !== "function") {
  throw new Error("missing mock language model for ai@" + aiPkg.version);
}

const usage = {
  inputTokens: { total: 4, noCache: 2, cacheRead: 1, cacheWrite: 1 },
  outputTokens: { total: 3, text: 2, reasoning: 1 },
};

function telemetry(integration) {
  const settings = {
    isEnabled: true,
    recordInputs: false,
    recordOutputs: false,
    integrations: [integration],
  };
  return major >= 7
    ? { telemetry: settings }
    : { experimental_telemetry: settings };
}

function generateResult(text) {
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: "stop", raw: "stop" },
    usage,
    response: {
      id: "matrix-response",
      modelId: "fixture-model",
      timestamp: new Date("2026-09-12T00:00:00.000Z"),
    },
    warnings: [],
  };
}

const writer = memoryWriter();
const integration = agentInspect({
  writer,
  runName: "peer-matrix",
  capture: "metadata-only",
});

await generateText({
  model: new MockLanguageModel({
    provider: "fixture-provider",
    modelId: "fixture-model",
    doGenerate: generateResult("matrix answer"),
  }),
  prompt: "matrix secret prompt",
  ...telemetry(integration),
});
await integration.flush();

const events = writer.getEvents();
const serialized = JSON.stringify(events);
if (serialized.includes("matrix secret prompt") || serialized.includes("matrix answer")) {
  throw new Error("metadata-only capture persisted prompt or output text");
}
const llmOk = events.find((e) => e.kind === "LLM" && e.status === "ok");
if (!llmOk?.tokenUsage) {
  throw new Error("missing tokenUsage on LLM ok event");
}

const streamWriter = memoryWriter();
const streamIntegration = agentInspect({
  writer: streamWriter,
  runName: "peer-matrix-stream",
  capture: "metadata-only",
});
const streamed = streamText({
  model: new MockLanguageModel({
    provider: "fixture-provider",
    modelId: "stream-model",
    doStream: {
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          controller.enqueue({ type: "text-start", id: "text-1" });
          controller.enqueue({ type: "text-delta", id: "text-1", delta: "streamed matrix" });
          controller.enqueue({ type: "text-end", id: "text-1" });
          controller.enqueue({
            type: "finish",
            finishReason: { unified: "stop", raw: "stop" },
            usage,
          });
          controller.close();
        },
      }),
      response: { headers: {} },
    },
  }),
  prompt: "matrix stream prompt",
  ...telemetry(streamIntegration),
});
await streamed.text;
await streamIntegration.flush();
await streamIntegration.close();
if (!streamWriter.getEvents().some((e) => e.kind === "LLM" && e.status === "ok")) {
  throw new Error("streamText did not persist an LLM ok event");
}

let existingCallback = false;
const callbackWriter = memoryWriter();
const callbackIntegration = agentInspect({
  writer: callbackWriter,
  runName: "peer-matrix-callback",
});
await generateText({
  model: new MockLanguageModel({
    provider: "fixture-provider",
    modelId: "callback-model",
    doGenerate: generateResult("callback answer"),
  }),
  prompt: "callback prompt",
  ...(major >= 7
    ? {
        telemetry: {
          recordInputs: false,
          recordOutputs: false,
          integrations: [callbackIntegration],
        },
        onEnd: () => {
          existingCallback = true;
        },
      }
    : {
        experimental_telemetry: {
          isEnabled: true,
          recordInputs: false,
          recordOutputs: false,
          integrations: [callbackIntegration],
        },
        onFinish: () => {
          existingCallback = true;
        },
      }),
});
if (!existingCallback) {
  throw new Error("existing application telemetry callback did not run");
}

const toolWriter = memoryWriter();
const toolIntegration = agentInspect({
  writer: toolWriter,
  runName: "peer-matrix-tool",
});
let toolStep = 0;
await generateText({
  model: new MockLanguageModel({
    provider: "fixture-provider",
    modelId: "tool-model",
    doGenerate: async () => {
      toolStep += 1;
      if (toolStep === 1) {
        return {
          content: [
            {
              type: "tool-call",
              toolCallId: "tool-1",
              toolName: "lookup",
              input: JSON.stringify({ q: "matrix" }),
            },
          ],
          finishReason: { unified: "tool-calls", raw: "tool-calls" },
          usage,
          response: {
            id: "tool-response-1",
            modelId: "tool-model",
            timestamp: new Date("2026-09-12T00:00:00.000Z"),
          },
          warnings: [],
        };
      }
      return generateResult("tool answer");
    },
  }),
  tools: {
    lookup: tool({
      description: "lookup",
      inputSchema: jsonSchema({
        type: "object",
        properties: { q: { type: "string" } },
        required: ["q"],
        additionalProperties: false,
      }),
      execute: async () => ({ ok: true }),
    }),
  },
  prompt: "tool prompt",
  stopWhen: stepCountIs(5),
  ...telemetry(toolIntegration),
});
await toolIntegration.flush();
const toolEvents = toolWriter.getEvents().filter((e) => e.kind === "TOOL");
if (toolEvents.filter((e) => e.status === "running").length !== 1) {
  throw new Error(
    "expected one recorded tool start per attempt; events=" +
      JSON.stringify(toolWriter.getEvents().map((e) => [e.kind, e.status, e.name])),
  );
}
if (toolEvents.filter((e) => e.status === "ok").length !== 1) {
  throw new Error("expected one recorded tool finish per attempt");
}

const concurrentWriters = [memoryWriter(), memoryWriter()];
await Promise.all(
  concurrentWriters.map((writer, index) => {
    const concurrentIntegration = agentInspect({
      writer,
      runName: "peer-matrix-concurrent-" + index,
    });
    return generateText({
      model: new MockLanguageModel({
        provider: "fixture-provider",
        modelId: "concurrent-model",
        doGenerate: generateResult("concurrent " + index),
      }),
      prompt: "concurrent prompt " + index,
      ...telemetry(concurrentIntegration),
    }).then(() => concurrentIntegration.flush());
  }),
);
for (const [index, writer] of concurrentWriters.entries()) {
  const recorded = writer.getEvents();
  const runs = recorded.filter((e) => e.kind === "RUN" && e.status === "ok");
  const run = runs[0];
  if (
    runs.length !== 1 ||
    run.name !== "peer-matrix-concurrent-" + index ||
    recorded.some((e) => e.runId !== run.runId) ||
    recorded.some((e) => e.kind !== "RUN" && e.parentId !== run.eventId)
  ) {
    throw new Error("concurrent generation mixed or dropped run " + index);
  }
}

let retryAttempts = 0;
const retryWriter = memoryWriter();
const retryIntegration = agentInspect({
  writer: retryWriter,
  runName: "peer-matrix-retry",
});
await generateText({
  model: new MockLanguageModel({
    provider: "fixture-provider",
    modelId: "retry-model",
    doGenerate: async () => {
      retryAttempts += 1;
      if (retryAttempts === 1) {
        throw new APICallError({
          message: "matrix retryable failure",
          url: "https://example.invalid/matrix",
          requestBodyValues: {},
          statusCode: 429,
          isRetryable: true,
        });
      }
      return generateResult("retry answer");
    },
  }),
  prompt: "retry prompt",
  maxRetries: 1,
  ...telemetry(retryIntegration),
});
await retryIntegration.flush();
if (retryAttempts !== 2) {
  throw new Error("expected the SDK to retry the failed model call once");
}
if (retryWriter.getEvents().filter((e) => e.kind === "RUN" && e.status === "ok").length !== 1) {
  throw new Error("retried generation did not record one successful run");
}

const errorWriter = memoryWriter();
let modelErrorPreserved = false;
const errorIntegration = agentInspect({
  writer: errorWriter,
  runName: "peer-matrix-error",
});
try {
  await generateText({
    model: new MockLanguageModel({
      provider: "fixture-provider",
      modelId: "error-model",
      doGenerate: async () => {
        throw new Error("matrix model error");
      },
    }),
    prompt: "error prompt",
    maxRetries: 0,
    ...telemetry(errorIntegration),
  });
} catch (error) {
  if (!(error instanceof Error) || error.message !== "matrix model error") throw error;
  modelErrorPreserved = true;
}
if (!modelErrorPreserved) {
  throw new Error("model error was not propagated to the application");
}
await errorIntegration.flush();
await errorIntegration.close();

const abortWriter = memoryWriter();
const abortIntegration = agentInspect({
  writer: abortWriter,
  runName: "peer-matrix-abort",
});
let abortPreserved = false;
const abort = new AbortController();
try {
  await generateText({
    model: new MockLanguageModel({
      provider: "fixture-provider",
      modelId: "abort-model",
      doGenerate: async () => {
        abort.abort();
        throw abort.signal.reason;
      },
    }),
    prompt: "abort prompt",
    abortSignal: abort.signal,
    ...telemetry(abortIntegration),
  });
} catch (error) {
  if (!(error instanceof Error) || !/abort/i.test(error.name + " " + error.message)) throw error;
  abortPreserved = true;
}
if (!abortPreserved) {
  throw new Error("abort was not propagated to the application");
}
await abortIntegration.flush();
await abortIntegration.close();

const adapterEntry = require.resolve("@agent-inspect/ai-sdk");
const adapterRequire = createRequire(adapterEntry);
const resolvedRoot = adapterRequire.resolve("agent-inspect");
if (
  realpathSync(resolvedRoot) !== realpathSync(require.resolve("agent-inspect")) ||
  !realpathSync(resolvedRoot).startsWith(
    realpathSync(join(process.cwd(), "node_modules", "agent-inspect")) + sep,
  )
) {
  throw new Error("adapter did not resolve the consumer's public agent-inspect");
}

const { agentInspect: cjsFactory } = require("@agent-inspect/ai-sdk");
const cjsIntegration = cjsFactory({ capture: "metadata-only" });
if (typeof cjsIntegration.flush !== "function") {
  throw new Error("CJS adapter export is missing flush()");
}

await integration.close();
await integration.close();
if (integration.getDiagnostics().closeFailures !== 0) {
  throw new Error("adapter shutdown reported a close failure");
}

console.log(JSON.stringify({
  peer: process.env.AGENT_INSPECT_AI_SDK_PEER,
  aiVersion: aiPkg.version,
  tokenUsage: llmOk.tokenUsage,
  node: process.versions.node,
  ok: true,
}));
`,
  );
}

function runPeer(peer, rootTgz, adapterTgz) {
  const dir = mkdtempSync(path.join(os.tmpdir(), `ai-peer-${peer.id}-`));
  try {
    writeConsumer(dir);
    run(
      "npm install peer+packs",
      "npm",
      [
        "install",
        "--no-package-lock",
        "--no-save",
        peer.spec,
        `file:${rootTgz}`,
        `file:${adapterTgz}`,
      ],
      { cwd: dir, env: { ...process.env, npm_config_engine_strict: "false" } },
    );
    const adapterResolved = path.join(
      dir,
      "node_modules",
      "@agent-inspect",
      "ai-sdk",
      "package.json",
    );
    if (!existsSync(adapterResolved)) {
      fail(`${peer.id} did not resolve @agent-inspect/ai-sdk from the consumer`);
    }
    const rootResolved = path.join(dir, "node_modules", "agent-inspect", "package.json");
    if (!existsSync(rootResolved)) {
      fail(`${peer.id} did not resolve public agent-inspect from the consumer`);
    }
    const rootManifest = JSON.parse(readFileSync(rootResolved, "utf8"));
    if (rootManifest.name !== "agent-inspect") {
      fail(
        `${peer.id} resolved ${rootManifest.name} instead of public agent-inspect`,
      );
    }
    const tscBin = path.join(root, "node_modules", "typescript", "bin", "tsc");
    if (!existsSync(tscBin)) {
      fail(`${peer.id} cannot check type imports because TypeScript is missing`);
    }
    run("type imports", process.execPath, [tscBin, "-p", "tsconfig.json"], {
      cwd: dir,
    });
    const result = run("smoke", "node", ["smoke.mjs"], {
      cwd: dir,
      env: { ...process.env, AGENT_INSPECT_AI_SDK_PEER: peer.id, AGENT_INSPECT_AI_SDK_SPEC: peer.spec },
    });
    console.log(result.stdout.trim());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function runAiSdkPeerMatrix(options = {}) {
  const peers = options.peers ?? AI_SDK_MATRIX_PEERS;
  const coreDist = path.join(root, "packages/core/dist/index.mjs");
  const adapterDist = path.join(root, "packages/ai-sdk/dist/index.mjs");
  const rootManifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  if (rootManifest.name !== "agent-inspect") {
    fail("matrix must pack the public root agent-inspect package");
  }
  if (!existsSync(coreDist) || !existsSync(adapterDist)) {
    fail("build packages/core and packages/ai-sdk before running this matrix");
  }

  const tarballDir = mkdtempSync(path.join(os.tmpdir(), "ai-peer-tgz-"));
  try {
    const rootTgz = packPackage("pack agent-inspect", root, tarballDir);
    const adapterTgz = packPackage(
      "pack @agent-inspect/ai-sdk",
      path.join(root, "packages/ai-sdk"),
      tarballDir,
    );
    const rootIntegrity = sha512File(rootTgz);
    const adapterIntegrity = sha512File(adapterTgz);
    const nodeMajor = currentNodeMajor();
    const rows = [];

    for (const peer of peers) {
      if (process.env.AGENT_INSPECT_AI_SDK_MATRIX_DROP_PEER === peer.id) {
        continue;
      }
      if (nodeMajor < peer.minNode) {
        rows.push({
          peer: peer.id,
          status: "blocked",
          required: peer.required,
          reason: `AI SDK ${peer.major} requires Node >=${peer.minNode}; current Node is ${process.versions.node}`,
        });
        continue;
      }
      try {
        if (process.env.AGENT_INSPECT_AI_SDK_MATRIX_FAIL_PEER === peer.id) {
          throw new Error(`forced failure for ${peer.id}`);
        }
        runPeer(peer, rootTgz, adapterTgz);
        rows.push({
          peer: peer.id,
          status: "pass",
          required: peer.required !== false,
          spec: peer.spec,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        rows.push({
          peer: peer.id,
          status: "fail",
          required: peer.required !== false,
          spec: peer.spec,
          error: message,
        });
      }
    }

    const evaluation = evaluateAiSdkMatrix(rows, peers);
    const report = {
      node: process.versions.node,
      rootTarball: path.basename(rootTgz),
      rootSha512: rootIntegrity,
      adapterTarball: path.basename(adapterTgz),
      adapterSha512: adapterIntegrity,
      matrix: rows,
    };
    console.log(JSON.stringify(report, null, 2));
    if (!evaluation.ok) {
      fail("peer matrix failures", evaluation.failures.join("\n"));
    }
    return report;
  } finally {
    rmSync(tarballDir, { recursive: true, force: true });
  }
}

const invokedDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  await runAiSdkPeerMatrix();
}

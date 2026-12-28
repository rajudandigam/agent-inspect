/**
 * Isolated Vitest peer matrix for majors 2, 3, 4, and 5.
 * Packs the public root `agent-inspect` tarball plus `@agent-inspect/vitest`.
 * Run from repo root after build:
 *   node scripts/vitest-peer-matrix.mjs
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const VITEST_MATRIX_PEERS = [
  { id: "vitest-2.1.9", spec: "vitest@2.1.9", required: true, minNode: "20.0.0" },
  { id: "vitest-3.2.6", spec: "vitest@3.2.6", required: true, minNode: "20.0.0" },
  { id: "vitest-3.2.7", spec: "vitest@3.2.7", required: true, minNode: "20.0.0" },
  { id: "vitest-4.1.12", spec: "vitest@4.1.12", required: true, minNode: "20.0.0" },
  { id: "vitest-5.1.2", spec: "vitest@5.1.2", required: true, minNode: "22.12.0" },
];

export function currentNodeVersion(version = process.versions.node) {
  return String(version);
}

function parseVersion(version) {
  return String(version)
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

export function nodeSatisfies(minNode, version = process.versions.node) {
  const current = parseVersion(version);
  const required = parseVersion(minNode);
  for (let i = 0; i < 3; i += 1) {
    if ((current[i] ?? 0) > (required[i] ?? 0)) return true;
    if ((current[i] ?? 0) < (required[i] ?? 0)) return false;
  }
  return true;
}

export function evaluateVitestMatrix(rows, peers = VITEST_MATRIX_PEERS) {
  const required = peers.filter((peer) => peer.required);
  const failures = [];
  const seen = new Map();

  for (const row of rows) {
    seen.set(row.peer, (seen.get(row.peer) ?? 0) + 1);
  }

  for (const peer of required) {
    const count = seen.get(peer.id) ?? 0;
    if (count !== 1) {
      failures.push(`${peer.id}: expected exactly one result, got ${count}`);
    }
  }

  for (const row of rows) {
    if (row.required && row.status !== "pass") {
      failures.push(`${row.peer}: required row status ${row.status}`);
    }
  }

  return { ok: failures.length === 0, failures };
}

function fail(message, detail = "") {
  throw new Error(
    `[vitest-peer-matrix] ${message}${detail ? `\n${detail}` : ""}`,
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
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(
    path.join(dir, "package.json"),
    `${JSON.stringify(
      { name: "vitest-peer-matrix-consumer", private: true, type: "module" },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    path.join(dir, "vitest.config.mjs"),
    `import { createAgentInspectVitestReporter } from "@agent-inspect/vitest";

export default {
  test: {
    fileParallelism: true,
    reporters: [
      "default",
      createAgentInspectVitestReporter({
        artifactDir: process.env.AGENT_INSPECT_ARTIFACT_DIR,
        retainSuccessful: true,
      }),
    ],
  },
};
`,
  );
  writeFileSync(
    path.join(dir, "src", "alpha.test.mjs"),
    `import { expect, test } from "vitest";
import { openTrace } from "agent-inspect/readers";
import { agentInspectVitestMatchers } from "@agent-inspect/vitest";

async function read() {
  return openTrace(
    { type: "file", path: process.env.AGENT_INSPECT_TRACE_PATH },
    { format: "agent-inspect-jsonl" },
  );
}

test("shared name", async ({ task }) => {
  task.meta.agentInspect = { artifactLabel: "alpha-shared", runId: "run-alpha", tracePath: process.env.AGENT_INSPECT_TRACE_PATH };
  const present = agentInspectVitestMatchers.toHaveRequiredTool({ read: await read() }, "lookup");
  expect(present.pass).toBe(true);
});

test("rejects missing tool", async ({ task }) => {
  task.meta.agentInspect = { artifactLabel: "alpha-missing", runId: "run-missing", tracePath: process.env.AGENT_INSPECT_TRACE_PATH };
  const missing = agentInspectVitestMatchers.toHaveRequiredTool({ read: await read() }, "charge_card");
  if (missing.pass) {
    throw new Error("matcher unexpectedly accepted a missing tool");
  }
  expect(missing.pass, missing.message()).toBe(true);
});
`,
  );
  writeFileSync(
    path.join(dir, "src", "beta.test.mjs"),
    `import { expect, test } from "vitest";

test("shared name", ({ task }) => {
  task.meta.agentInspect = { artifactLabel: "beta-shared", runId: "run-beta", tracePath: process.env.AGENT_INSPECT_TRACE_PATH };
  expect(true).toBe(true);
});

test("unassociated failure", () => {
  throw new Error("unassociated test has no trace");
});
`,
  );
  writeFileSync(
    path.join(dir, "src", "retry.test.mjs"),
    `import { expect, test } from "vitest";

let attempts = 0;
test("retries then passes", { retry: 1 }, ({ task }) => {
  attempts += 1;
  task.meta.agentInspect = { artifactLabel: "retry", runId: "run-retry", tracePath: process.env.AGENT_INSPECT_TRACE_PATH };
  if (attempts === 1) {
    throw new Error("first attempt fails");
  }
  expect(attempts).toBe(2);
});
`,
  );
  writeFileSync(
    path.join(dir, "assert-artifacts.mjs"),
    `import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const artifactDir = process.env.AGENT_INSPECT_ARTIFACT_DIR;
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else files.push(path.relative(artifactDir, full).split(path.sep).join("/"));
  }
}
walk(artifactDir);
files.sort();

const expected = [
  ["tests/alpha/shared-name-alpha-shared", "shared name", "alpha.test.mjs", "passed", "run-alpha", 1],
  ["tests/alpha/rejects-missing-tool-alpha-missing", "rejects missing tool", "alpha.test.mjs", "failed", "run-missing", 1],
  ["tests/beta/shared-name-beta-shared", "shared name", "beta.test.mjs", "passed", "run-beta", 1],
  ["tests/retry/retries-then-passes-retry", "retries then passes", "retry.test.mjs", "passed", "run-retry", 2],
];
const expectedFiles = ["stale-failure-summary.md"];
for (const [dir, name, file, status, runId, attempt] of expected) {
  expectedFiles.push(dir + "/report.json", dir + "/summary.md");
  assert.ok(files.includes(dir + "/report.json"), "missing " + dir + "/report.json; found " + JSON.stringify(files));
  const report = JSON.parse(readFileSync(path.join(artifactDir, dir, "report.json"), "utf8"));
  const result = report.manifest.results[0];
  assert.equal(result.name, name);
  assert.equal(result.file, file);
  assert.equal(result.status, status);
  assert.ok(result.testId);
  assert.equal(report.trace.runId, runId);
  assert.equal(report.trace.attempt, attempt, name + " attempt");
}
assert.deepEqual(files, expectedFiles.sort());
console.log(JSON.stringify({ artifacts: expected.length, ok: true }));
`,
  );
}

function writeTraceSetup(dir) {
  writeFileSync(
    path.join(dir, "write-trace.mjs"),
    `import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { inspectRun, step } from "agent-inspect";

const traceDir = path.join(process.cwd(), "traces");
mkdirSync(traceDir, { recursive: true });
await inspectRun(
  "matrix-run",
  async () => {
    await step.tool("lookup", async () => ({ id: "doc-1" }));
    return "ok";
  },
  { silent: true, traceDir },
);
const traceFile = readdirSync(traceDir).find((name) => name.endsWith(".jsonl"));
if (!traceFile) throw new Error("matrix trace was not written");
console.log(path.join(traceDir, traceFile));
`,
  );
}

function runPeer(peer, rootTgz, adapterTgz) {
  const dir = mkdtempSync(path.join(os.tmpdir(), `vitest-peer-${peer.id}-`));
  try {
    writeConsumer(dir);
    const artifactDir = path.join(dir, "artifacts");
    mkdirSync(artifactDir, { recursive: true });
    writeFileSync(
      path.join(artifactDir, "stale-failure-summary.md"),
      "# stale\\n\\n- Test: stale failure\\n- Status: failed\\n",
    );
    writeTraceSetup(dir);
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
    const tracePath = run("write matrix trace", process.execPath, ["write-trace.mjs"], {
      cwd: dir,
    }).stdout.trim();
    const vitestBin = path.join(dir, "node_modules", "vitest", "vitest.mjs");
    const vitestCli = existsSync(vitestBin)
      ? vitestBin
      : path.join(dir, "node_modules", "vitest", "dist", "cli.js");
    const env = {
      ...process.env,
      AGENT_INSPECT_ARTIFACT_DIR: artifactDir,
      AGENT_INSPECT_TRACE_PATH: tracePath,
    };
    const failed = spawnSync(
      process.execPath,
      [vitestCli, "run", "--config", "vitest.config.mjs"],
      { cwd: dir, encoding: "utf8", env },
    );
    if (failed.status === 0) {
      fail(`${peer.id} expected matcher rejection to fail the suite`);
    }
    const failedOutput = `${failed.stdout}\n${failed.stderr}`;
    if (!failedOutput.includes("rejects missing tool")) {
      fail(`${peer.id} matcher failure did not name the expected test`, failedOutput);
    }
    if (!/expected required tool charge_card/.test(failedOutput)) {
      fail(`${peer.id} matcher did not reject the bad trace for the expected reason`, failedOutput);
    }
    run("assert artifacts", process.execPath, ["assert-artifacts.mjs"], {
      cwd: dir,
      env,
    });

    writeFileSync(
      path.join(dir, "src", "alpha.test.mjs"),
      `import { expect, test } from "vitest";
test("shared name", ({ task }) => {
  task.meta.agentInspect = { artifactLabel: "alpha-clean", runId: "run-clean" };
  expect(true).toBe(true);
});
test("clean pass", () => { expect(1).toBe(1); });
`,
    );
    writeFileSync(
      path.join(dir, "src", "beta.test.mjs"),
      `import { expect, test } from "vitest";
test("shared name", () => { expect(true).toBe(true); });
`,
    );
    rmSync(path.join(dir, "src", "retry.test.mjs"));
    const snapshot = (base) => {
      const entries = {};
      const walk = (current) => {
        for (const name of readdirSync(current).sort()) {
          const full = path.join(current, name);
          if (statSync(full).isDirectory()) walk(full);
          else entries[path.relative(base, full).split(path.sep).join("/")] = readFileSync(full, "utf8");
        }
      };
      walk(base);
      return entries;
    };
    const beforeClean = snapshot(artifactDir);
    const cleanDir = path.join(dir, "clean-artifacts");
    mkdirSync(cleanDir, { recursive: true });
    const stale = "# stale\n\n- Test: stale failure\n- Status: failed\n";
    writeFileSync(path.join(cleanDir, "stale-failure-summary.md"), stale);
    const clean = spawnSync(
      process.execPath,
      [vitestCli, "run", "--config", "vitest.config.mjs"],
      {
        cwd: dir,
        encoding: "utf8",
        env: { ...env, AGENT_INSPECT_ARTIFACT_DIR: cleanDir },
      },
    );
    if (clean.status !== 0) {
      fail(`${peer.id} clean suite failed`, `${clean.stdout}\n${clean.stderr}`);
    }
    if (JSON.stringify(snapshot(artifactDir)) !== JSON.stringify(beforeClean)) {
      fail(`${peer.id} clean suite changed previous artifacts`);
    }
    const cleanFiles = snapshot(cleanDir);
    const cleanBase = "tests/alpha/shared-name-alpha-clean";
    const expectedClean = [
      "stale-failure-summary.md",
      cleanBase + "/report.json",
      cleanBase + "/summary.md",
    ].sort();
    if (JSON.stringify(Object.keys(cleanFiles).sort()) !== JSON.stringify(expectedClean)) {
      fail(
        `${peer.id} clean suite wrote unexpected artifacts`,
        JSON.stringify(Object.keys(cleanFiles)),
      );
    }
    const cleanReport = JSON.parse(cleanFiles[cleanBase + "/report.json"]);
    if (
      cleanFiles["stale-failure-summary.md"] !== stale ||
      cleanReport.manifest.results[0].status !== "passed" ||
      cleanReport.trace.runId !== "run-clean" ||
      cleanFiles[cleanBase + "/summary.md"].includes("Status: failed")
    ) {
      fail(`${peer.id} clean suite inherited a stale failure`, JSON.stringify(cleanFiles));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function runVitestPeerMatrix(options = {}) {
  const peers = options.peers ?? VITEST_MATRIX_PEERS;
  const coreDist = path.join(root, "packages/core/dist/index.mjs");
  const adapterDist = path.join(root, "packages/vitest/dist/index.mjs");
  const rootManifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  if (rootManifest.name !== "agent-inspect") {
    fail("matrix must pack the public root agent-inspect package");
  }
  if (!existsSync(coreDist) || !existsSync(adapterDist)) {
    fail("build packages/core and packages/vitest before running this matrix");
  }

  const tarballDir = mkdtempSync(path.join(os.tmpdir(), "vitest-peer-tgz-"));
  try {
    const rootTgz = packPackage("pack agent-inspect", root, tarballDir);
    const adapterTgz = packPackage(
      "pack @agent-inspect/vitest",
      path.join(root, "packages/vitest"),
      tarballDir,
    );
    const rows = [];
    for (const peer of peers) {
      if (process.env.AGENT_INSPECT_VITEST_MATRIX_DROP_PEER === peer.id) {
        continue;
      }
      if (!nodeSatisfies(peer.minNode)) {
        rows.push({
          peer: peer.id,
          status: "blocked",
          required: peer.required,
          reason: `${peer.spec} requires Node >=${peer.minNode}; current Node is ${process.versions.node}`,
        });
        continue;
      }
      try {
        if (process.env.AGENT_INSPECT_VITEST_MATRIX_FAIL_PEER === peer.id) {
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
        rows.push({
          peer: peer.id,
          status: "fail",
          required: peer.required !== false,
          spec: peer.spec,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const evaluation = evaluateVitestMatrix(rows, peers);
    const report = {
      node: process.versions.node,
      rootTarball: path.basename(rootTgz),
      rootSha512: sha512File(rootTgz),
      adapterTarball: path.basename(adapterTgz),
      adapterSha512: sha512File(adapterTgz),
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
  await runVitestPeerMatrix();
}

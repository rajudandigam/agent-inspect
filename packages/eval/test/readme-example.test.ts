import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const example = path.join(repoRoot, "packages/eval/examples/readme-example.mjs");
const readme = readFileSync(path.join(repoRoot, "packages/eval/README.md"), "utf8");

function runExample(args: string[] = []) {
  const traceDir = mkdtempSync(path.join(os.tmpdir(), "eval-readme-"));
  return spawnSync(process.execPath, [example, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, AGENT_INSPECT_TRACE_DIR: traceDir },
  });
}

describe("@agent-inspect/eval README example", () => {
  it("documents checks and a process exit instead of ignored rules", () => {
    expect(readme).toContain("evalRun");
    expect(readme).toContain("checks:");
    expect(readme).toContain("process.exitCode");
    expect(readme).toContain("is rejected with");
    expect(readme).toContain("AI_EVAL_INVALID_ARGUMENTS");
    expect(readme).not.toContain("rules: [/*");
  });

  it("passes a successful lookup run and fails when lookup is removed", () => {
    const pass = runExample();
    expect(pass.status, pass.stderr || pass.stdout).toBe(0);
    expect(JSON.parse(pass.stdout)).toMatchObject({ ok: true, status: "pass", findings: [] });

    const fail = runExample(["--missing-lookup"]);
    expect(fail.status, fail.stderr || fail.stdout).toBe(1);
    expect(JSON.parse(fail.stdout)).toMatchObject({
      ok: false,
      status: "fail",
      findings: ["eval.requiredTools"],
    });
  });
});

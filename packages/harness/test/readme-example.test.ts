import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const example = path.join(repoRoot, "packages/harness/examples/readme-example.mjs");
const readme = readFileSync(path.join(repoRoot, "packages/harness/README.md"), "utf8");

function runExample(args: string[] = []) {
  return spawnSync(process.execPath, [example, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("@agent-inspect/harness README example", () => {
  it("documents createFixtureRunner({ targets }) and omits the unsupported CLI", () => {
    expect(readme).toContain("createFixtureRunner({");
    expect(readme).toContain("targets:");
    expect(readme).toContain("runTarget");
    expect(readme).not.toContain("runner.register");
    expect(readme).not.toContain("agent-inspect harness");
  });

  it("runs a real target and fails an invalid target", () => {
    const pass = runExample();
    expect(pass.status, pass.stderr || pass.stdout).toBe(0);
    expect(JSON.parse(pass.stdout)).toMatchObject({ ok: true, output: "echo:hello" });

    const fail = runExample(["--invalid-target"]);
    expect(fail.status, fail.stderr || fail.stdout).toBe(1);
    expect(JSON.parse(fail.stdout)).toMatchObject({
      ok: false,
      code: "target_not_found",
      targetName: "missing",
    });
  });
});

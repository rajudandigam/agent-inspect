import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const example = path.join(repoRoot, "packages/guardrails/examples/readme-example.mjs");
const readme = readFileSync(path.join(repoRoot, "packages/guardrails/README.md"), "utf8");

function runExample(args: string[] = []) {
  return spawnSync(process.execPath, [example, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("@agent-inspect/guardrails README example", () => {
  it("documents a supported { text } input", () => {
    expect(readme).toContain('runGuardrails(');
    expect(readme).toContain("{ text:");
    expect(readme).not.toContain("traceEvents");
  });

  it("passes clean text and fails one banned phrase", () => {
    const pass = runExample();
    expect(pass.status, pass.stderr || pass.stdout).toBe(0);
    expect(JSON.parse(pass.stdout)).toMatchObject({ ok: true, failed: [] });

    const fail = runExample(["--banned"]);
    expect(fail.status, fail.stderr || fail.stdout).toBe(1);
    expect(JSON.parse(fail.stdout)).toMatchObject({
      ok: false,
      failed: ["guardrail.banned-phrase"],
    });
  });
});

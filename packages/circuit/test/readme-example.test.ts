import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const example = path.join(repoRoot, "packages/circuit/examples/readme-example.mjs");
const readme = readFileSync(path.join(repoRoot, "packages/circuit/README.md"), "utf8");

function runExample(args: string[] = []) {
  return spawnSync(process.execPath, [example, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("@agent-inspect/circuit README example", () => {
  it("documents an event array and an explicit threshold", () => {
    expect(readme).toContain("runCircuits(events");
    expect(readme).toContain("sameToolRepetition");
    expect(readme).not.toContain("runCircuits({ events })");
  });

  it("stays closed at the threshold and opens one repetition above", () => {
    const pass = runExample();
    expect(pass.status, pass.stderr || pass.stdout).toBe(0);
    expect(JSON.parse(pass.stdout)).toMatchObject({ ok: true, repeats: 3, open: [] });

    const fail = runExample(["--over-threshold"]);
    expect(fail.status, fail.stderr || fail.stdout).toBe(1);
    expect(JSON.parse(fail.stdout)).toMatchObject({
      ok: false,
      repeats: 4,
      open: ["circuit.same-tool-repetition"],
    });
  });
});

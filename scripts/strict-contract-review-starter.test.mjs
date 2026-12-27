import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const starter = path.join(root, "examples/starters/strict-contract-review");
const built =
  existsSync(path.join(root, "packages/core/dist/index.mjs")) &&
  existsSync(path.join(root, "packages/cli/dist/index.cjs")) &&
  existsSync(path.join(root, "packages/mcp/dist/index.mjs"));

describe("strict-contract-review starter", () => {
  it.skipIf(!built)("proves two-question checks, MCP cases, exits, and the offline report", () => {
    const result = spawnSync(process.execPath, ["prove.mjs"], {
      cwd: starter,
      encoding: "utf8",
    });
    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(result.stdout).toContain("Final output equal: yes");
    expect(result.stdout).toContain("Failing exit: 1");
    expect(result.stdout).toContain("Corrected exit: 0");
    expect(result.stdout).toContain("Typo config exit: 2");
    expect(result.stdout).toContain("Application-level tag comparison (until M3)");

    const html = readFileSync(path.join(starter, "report.html"), "utf8");
    expect(html).toContain('href="#first-mismatch"');
    expect(html).toContain('id="failed-call"');
    expect(html).toContain("does not include a prompt or raw document");
    expect(html).not.toContain("<script");
  });
});

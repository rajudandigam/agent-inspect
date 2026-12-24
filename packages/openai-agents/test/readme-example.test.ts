import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const example = path.join(repoRoot, "packages/openai-agents/examples/readme-example.mjs");
const readme = readFileSync(path.join(repoRoot, "packages/openai-agents/README.md"), "utf8");
const localGuide = readFileSync(path.join(repoRoot, "docs/OPENAI-AGENTS-LOCAL.md"), "utf8");

describe("@agent-inspect/openai-agents README example", () => {
  it("documents agentInspectProcessor in the package README and local guide", () => {
    expect(readme).toContain("agentInspectProcessor");
    expect(readme).not.toContain("agentInspectOpenAiAgents");
    expect(localGuide).toContain("agentInspectProcessor");
    expect(localGuide).not.toMatch(/[^r]agentInspect\(/);
    expect(localGuide).not.toContain('import { agentInspect }');
  });

  it("records a local callback, error span, and flush beside an existing processor", () => {
    const traceDir = mkdtempSync(path.join(os.tmpdir(), "openai-readme-"));
    const result = spawnSync(process.execPath, [example], {
      cwd: repoRoot,
      encoding: "utf8",
      env: { ...process.env, AGENT_INSPECT_TRACE_DIR: traceDir },
    });
    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      localOnly: true,
      installMode: "setTraceProcessors",
      existingStarts: 1,
      files: 1,
      diagnostics: 0,
    });
  });
});

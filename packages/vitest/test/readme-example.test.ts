import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const example = path.join(repoRoot, "packages/vitest/examples/readme-example.mjs");
const readme = readFileSync(path.join(repoRoot, "packages/vitest/README.md"), "utf8");

describe("@agent-inspect/vitest README example", () => {
  it("documents the named reporter, artifactDir, resolveTrace, and { read } matchers", () => {
    expect(readme).toContain("createAgentInspectVitestReporter");
    expect(readme).toContain("artifactDir");
    expect(readme).toContain("resolveTrace");
    expect(readme).toContain("expect({ read })");
    expect(readme).not.toContain("import agentInspectReporter from");
    expect(readme).not.toContain("traceDir:");
  });

  it("keeps the named failing test as the owner of the only artifact", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "vitest-readme-"));
    const result = spawnSync(process.execPath, [example], {
      cwd: repoRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        AGENT_INSPECT_ARTIFACT_DIR: path.join(root, "artifacts"),
        AGENT_INSPECT_TRACE_DIR: path.join(root, "traces"),
      },
    });
    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      matcherPass: true,
      matcherFail: false,
      artifactCount: 1,
      failedArtifacts: ["examples/agent.test.ts > missing lookup"],
    });
  });
});

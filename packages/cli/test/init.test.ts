import { access, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { initCommand, planInit } from "../src/init.js";

describe("init CLI", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-cli-init-"));
  });

  afterEach(async () => {
    process.exitCode = 0;
    vi.restoreAllMocks();
    await rm(tmpDir, { recursive: true, force: true });
  });

  it("dry-run reports planned files deterministically", async () => {
    const plan = await planInit({ framework: "custom", cwd: tmpDir });
    expect(plan.framework).toBe("custom");
    expect(plan.files.map((file) => file.path)).toEqual([
      "agent-inspect.config.ts",
      ".agent-inspect/.gitkeep",
      "examples/agent-inspect-demo.mjs",
    ]);
  });

  it("creates config, trace dir marker, and demo file", async () => {
    await initCommand({ framework: "custom", cwd: tmpDir, yes: true });
    await access(path.join(tmpDir, "agent-inspect.config.ts"));
    await access(path.join(tmpDir, ".agent-inspect/.gitkeep"));
    await access(path.join(tmpDir, "examples/agent-inspect-demo.mjs"));
    const config = await readFile(path.join(tmpDir, "agent-inspect.config.ts"), "utf8");
    expect(config).toContain("traceDir");
    const demo = await readFile(path.join(tmpDir, "examples/agent-inspect-demo.mjs"), "utf8");
    expect(demo).not.toMatch(/input:\s*\{/);
    expect(demo).toContain('from "agent-inspect"');
    expect(demo).toContain("observe");
    expect(demo).toContain('step.tool("lookup_orders"');
    expect(demo).toContain('step("answer"');
    expect(demo).toContain("match.count");
  });

  it.skipIf(process.platform === "win32")(
    "creates the trace directory owner-only (0700)",
    async () => {
      await initCommand({ framework: "custom", cwd: tmpDir, yes: true });
      const info = await stat(path.join(tmpDir, ".agent-inspect"));
      expect(info.mode & 0o777).toBe(0o700);
    },
  );

  it("supports --json dry-run output", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand({ framework: "ai-sdk", cwd: tmpDir, dryRun: true, json: true });
    const payload = JSON.parse(String(logSpy.mock.calls[0]?.[0]));
    expect(payload.framework).toBe("ai-sdk");
    expect(payload.dryRun).toBe(true);
    expect(payload.planned.length).toBeGreaterThan(0);
  });

  it("ai-sdk demo uses real MockLanguageModelV3 telemetry wiring", async () => {
    await initCommand({ framework: "ai-sdk", cwd: tmpDir, yes: true });
    const demo = await readFile(
      path.join(tmpDir, "examples/agent-inspect-ai-sdk-demo.mjs"),
      "utf8",
    );
    expect(demo).toContain('from "ai"');
    expect(demo).toContain('from "ai/test"');
    expect(demo).toContain("MockLanguageModelV3");
    expect(demo).toContain("experimental_telemetry");
    expect(demo).toContain("integrations: [integration]");
    expect(demo).toContain("lookup_orders");
    expect(demo).toContain("delete_orders");
    expect(demo).toContain("selectRunIdByName");
    expect(demo).toContain("JSON.stringify({ userId: \"u1\" })");
    expect(demo).toContain("assertToolExecuted");
    expect(demo).not.toContain("getTelemetryMetadata");
    expect(demo).not.toContain("getTelemetryHandlers");
    expect(demo).not.toContain('from "agent-inspect"');
  });

  it("adds GitHub workflow snippet with --ci github", async () => {
    await initCommand({ framework: "custom", cwd: tmpDir, ci: "github", yes: true });
    const workflow = await readFile(
      path.join(tmpDir, ".github/workflows/agent-inspect-artifacts.yml"),
      "utf8",
    );
    expect(workflow).toContain("upload-artifact");
    expect(workflow).toContain("--preset trajectory");
    expect(workflow).toContain("--evidence-on fail");
    expect(workflow).toContain("verify-safe . --dir .agent-inspect");
    expect(workflow).not.toContain("OPENAI_API_KEY");
  });

  it("aliases observe and manual frameworks to custom", async () => {
    const observe = await planInit({ framework: "observe", cwd: tmpDir });
    const manual = await planInit({ framework: "manual", cwd: tmpDir });
    expect(observe.framework).toBe("custom");
    expect(manual.framework).toBe("custom");
  });

  it("keeps the custom demo nested lookup on observe and manual aliases", async () => {
    await initCommand({ framework: "observe", cwd: tmpDir, yes: true });
    const observeDemo = await readFile(path.join(tmpDir, "examples/agent-inspect-demo.mjs"), "utf8");
    expect(observeDemo).toContain('step.tool("lookup_orders"');

    const manualDir = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-cli-init-manual-"));
    try {
      await initCommand({ framework: "manual", cwd: manualDir, yes: true });
      const manualDemo = await readFile(path.join(manualDir, "examples/agent-inspect-demo.mjs"), "utf8");
      expect(manualDemo).toBe(observeDemo);
    } finally {
      await rm(manualDir, { recursive: true, force: true });
    }
  });

  it("does not rewrite an existing custom demo on a second init", async () => {
    await initCommand({ framework: "custom", cwd: tmpDir, yes: true });
    const first = await readFile(path.join(tmpDir, "examples/agent-inspect-demo.mjs"), "utf8");
    await initCommand({ framework: "custom", cwd: tmpDir, yes: true });
    const second = await readFile(path.join(tmpDir, "examples/agent-inspect-demo.mjs"), "utf8");
    expect(second).toBe(first);
  });
});

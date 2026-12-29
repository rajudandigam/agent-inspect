import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkCommand } from "../src/check.js";

function jsonl(...rows: unknown[]): string {
  return `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;
}

function event(eventId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "0.2",
    eventId,
    runId: "run-retrieval",
    kind: "RUN",
    name: "docqa",
    status: "ok",
    timestamp: "2026-12-28T00:00:00.000Z",
    confidence: "explicit",
    source: { type: "manual" },
    ...overrides,
  };
}

async function runCheck(target: string, options: Parameters<typeof checkCommand>[1] = {}) {
  const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  await checkCommand(target, { json: true, ...options });
  const output = String(logSpy.mock.calls[0]?.[0] ?? "{}");
  logSpy.mockRestore();
  return JSON.parse(output) as {
    status?: string;
    findings?: { ruleId?: string }[];
  };
}

describe("retrieval evidence checks", () => {
  let tmp: string;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-retrieval-cli-"));
    process.exitCode = 0;
  });

  afterEach(async () => {
    process.exitCode = 0;
    vi.restoreAllMocks();
    await rm(tmp, { recursive: true, force: true });
  });

  it.each([
    ["right", "expected-source-returned", "passed", 0, "pass"],
    ["wrong or empty", "expected-source-returned", "failed", 1, "fail"],
    ["unrelated pass", "fixture-ready", "passed", 1, "fail"],
  ] as const)(
    "lets --required-tool pass for %s while the named contract requires the source observation",
    async (_label, outcomeName, outcomeStatus, namedExit, namedStatus) => {
      const file = path.join(tmp, `${outcomeName}-${outcomeStatus}.jsonl`);
      await writeFile(
        file,
        jsonl(
          event("run"),
          event("tool", {
            kind: "TOOL",
            name: "tool:retrieve-documents",
            attributes: { toolName: "retrieve-documents" },
          }),
          event("outcome", {
            kind: "OUTCOME",
            name: outcomeName,
            status: outcomeStatus === "passed" ? "ok" : "error",
            attributes: { outcomeName, outcomeStatus },
          }),
          event("answer", { kind: "LLM", name: "llm:answer" }),
        ),
        "utf-8",
      );

      const pathOnly = await runCheck(file, {
        preset: "trajectory",
        requiredTool: ["retrieve-documents"],
      });
      expect(process.exitCode).toBe(0);
      expect(pathOnly.status).toBe("pass");

      process.exitCode = 0;
      const config = path.join(tmp, "lookup.json");
      await writeFile(
        config,
        JSON.stringify({
          contract: {
            tools: { required: ["retrieve-documents"] },
            observations: {
              required: ["expected-source-returned"],
              failOn: ["failed", "unknown", "skipped"],
            },
          },
        }),
        "utf-8",
      );
      const named = await runCheck(file, { config });
      expect(process.exitCode).toBe(namedExit);
      expect(named.status).toBe(namedStatus);
      if (outcomeName === "fixture-ready") {
        expect(named.findings?.some((finding) => finding.ruleId === "contract.observation.required")).toBe(
          true,
        );
      }
    },
  );
});

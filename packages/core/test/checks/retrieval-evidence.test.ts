import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { defineTraceContract, evaluateTraceContract } from "../../src/checks/contract.js";
import { evaluateTraceContractDecision } from "../../src/checks/contract-decision.js";
import { inspectRun, observeOutcome, step } from "../../src/index.js";
import { openTraceFile } from "../../src/readers/index.js";

const TOOL = "retrieve-documents";
const RULE = "expected-source-returned";
const TARGET = "leave-v3";
const OTHER = "travel-v1";
const REPLY = "See the employee portal.";

const namedContract = defineTraceContract({
  tools: { required: [TOOL] },
  observations: {
    required: [RULE],
    failOn: ["failed", "unknown", "skipped"],
  },
});

const requiredToolOnly = defineTraceContract({
  tools: { required: [TOOL] },
});

describe("named lookup observations", () => {
  let tmp: string;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-retrieval-"));
  });

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it.each([
    ["right", [{ id: TARGET }], "present", "pass"],
    ["wrong", [{ id: OTHER }], "present", "fail"],
    ["empty", [], "present", "fail"],
    ["unrelated only", [{ id: TARGET }], "unrelated", "fail"],
  ] as const)("locks %s retrieval evidence on a named source check", async (_name, docs, observation, expected) => {
    const reply = await inspectRun(
      "docqa",
      async () => {
        await step.tool(TOOL, async () => {
          if (observation === "unrelated") {
            await observeOutcome("fixture-ready", {
              expectation: "Fixture loaded",
              status: "passed",
            });
          } else {
            await observeOutcome(RULE, {
              expectation: "The leave policy was returned",
              status: docs.some((doc) => doc.id === TARGET) ? "passed" : "failed",
              method: "custom",
              actual: { count: docs.length },
            });
          }
          return docs;
        });
        return step.llm("answer", () => REPLY);
      },
      { silent: true, traceDir: tmp },
    );

    expect(reply).toBe(REPLY);

    const files = (await readdir(tmp)).filter((file) => file.endsWith(".jsonl"));
    expect(files).toHaveLength(1);
    const file = path.join(tmp, files[0]!);
    const bytes = await readFile(file, "utf-8");
    expect(bytes).not.toContain("NEVER_CAPTURE_BODY");

    const read = await openTraceFile(file);
    expect(evaluateTraceContract({ read }, requiredToolOnly).status).toBe("pass");

    const named = evaluateTraceContractDecision({ read }, namedContract, { strict: true });
    expect(named.result.status).toBe(expected);
    if (observation === "unrelated") {
      expect(
        named.result.findings.some((finding) => finding.ruleId === "contract.observation.required"),
      ).toBe(true);
    }
  });
});

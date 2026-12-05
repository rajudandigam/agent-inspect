import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inspectRun } from "agent-inspect";
import {
  defineTraceContract,
  evaluateTraceContractRead,
} from "agent-inspect/checks";
import { openTraceFile } from "agent-inspect/readers";

import { resetMcpToolCallIdsForTests, wrapMcpClient } from "../src/index.js";

const contract = defineTraceContract({
  tools: {
    arguments: [
      {
        tool: "get_component",
        path: "/name",
        operator: "equals",
        expected: "Tag",
        occurrence: "any",
      },
    ],
  },
});

function fixtureClient() {
  return wrapMcpClient(
    {
      // The wrapper keeps this type, so the fixture accepts the metadata bag like a real client's options.
      async callTool(
        { name }: { name: string; arguments?: Record<string, unknown> },
        _options?: { metadata?: Record<string, unknown> },
      ) {
        return { content: [{ type: "text", text: `ok:${name}` }] };
      },
    },
    { serverName: "fixture-design-system" },
  );
}

describe("@agent-inspect/mcp structured tool arguments", () => {
  let traceDir: string;

  beforeEach(async () => {
    resetMcpToolCallIdsForTests();
    traceDir = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-mcp-args-"));
  });

  afterEach(async () => {
    await rm(traceDir, { recursive: true, force: true });
  });

  async function evaluate(run: (client: ReturnType<typeof fixtureClient>) => Promise<unknown>) {
    const client = fixtureClient();
    await inspectRun("mcp-args", () => run(client), { traceDir });
    const traceFile = (await readdir(traceDir)).find((file) => file.endsWith(".jsonl"));
    expect(traceFile).toBeDefined();
    return evaluateTraceContractRead(await openTraceFile(path.join(traceDir, traceFile!)), contract);
  }

  it("fails closed by default: the wrapper keeps only an argument summary", async () => {
    const result = await evaluate((client) =>
      client.callTool({ name: "get_component", arguments: { name: "Tag" } }),
    );
    expect(result.status).toBe("fail");
    expect(result.findings.map((finding) => finding.message).join("\n")).toContain(
      "Structured argument evidence unavailable",
    );
  });

  it("evaluates arguments passed in the per-call metadata bag", async () => {
    const args = { name: "Tag" };
    const result = await evaluate((client) =>
      client.callTool({ name: "get_component", arguments: args }, { metadata: { arguments: args } }),
    );
    expect(result.status).toBe("pass");
  });

  it("fails a mismatched value from the per-call metadata bag", async () => {
    const args = { name: "Badge" };
    const result = await evaluate((client) =>
      client.callTool({ name: "get_component", arguments: args }, { metadata: { arguments: args } }),
    );
    expect(result.status).toBe("fail");
    expect(result.findings.map((finding) => finding.message).join("\n")).toContain(
      "did not equal expected",
    );
  });
});

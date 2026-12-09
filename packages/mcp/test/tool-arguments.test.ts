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

/** Task-specific: at least one Tag lookup AND all get_component before any write. */
const strictTagContract = defineTraceContract({
  run: { requireCompleted: true },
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
    orderRules: [
      {
        before: "get_component",
        after: "write_file",
        occurrenceMode: "all-occurrences",
        requireEndpoints: true,
      },
    ],
  },
});

/** Original independent any-argument + default first-occurrence order (gap demo). */
const looseAnyTagFirstOrder = defineTraceContract({
  run: { requireCompleted: true },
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
    orderRules: [
      {
        before: "get_component",
        after: "write_file",
        requireEndpoints: true,
      },
    ],
  },
});

const argsOnlyContract = defineTraceContract({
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

async function lookup(
  client: ReturnType<typeof fixtureClient>,
  name: string,
) {
  const args = { name };
  return client.callTool(
    { name: "get_component", arguments: args },
    { metadata: { arguments: args } },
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

  async function evaluate(
    run: (client: ReturnType<typeof fixtureClient>) => Promise<unknown>,
    contract = argsOnlyContract,
  ) {
    const client = fixtureClient();
    await inspectRun("mcp-args", () => run(client), { traceDir });
    const traceFile = (await readdir(traceDir)).find((file) =>
      file.endsWith(".jsonl"),
    );
    expect(traceFile).toBeDefined();
    return evaluateTraceContractRead(
      await openTraceFile(path.join(traceDir, traceFile!)),
      contract,
    );
  }

  it("fails closed by default: the wrapper keeps only an argument summary", async () => {
    const result = await evaluate((client) =>
      client.callTool({ name: "get_component", arguments: { name: "Tag" } }),
    );
    expect(result.status).toBe("fail");
    expect(
      result.findings.map((finding) => finding.message).join("\n"),
    ).toContain("Structured argument evidence unavailable");
  });

  it("evaluates arguments passed in the per-call metadata bag", async () => {
    const args = { name: "Tag" };
    const result = await evaluate((client) =>
      client.callTool(
        { name: "get_component", arguments: args },
        { metadata: { arguments: args } },
      ),
    );
    expect(result.status).toBe("pass");
  });

  it("fails a mismatched value from the per-call metadata bag", async () => {
    const args = { name: "Badge" };
    const result = await evaluate((client) =>
      client.callTool(
        { name: "get_component", arguments: args },
        { metadata: { arguments: args } },
      ),
    );
    expect(result.status).toBe("fail");
    expect(
      result.findings.map((finding) => finding.message).join("\n"),
    ).toContain("did not equal expected");
  });

  it("does not treat display label mcp:get_component as the contract tool name", async () => {
    const result = await evaluate(
      (client) => lookup(client, "Tag"),
      defineTraceContract({
        tools: { required: ["mcp:get_component"] },
      }),
    );
    expect(result.status).toBe("fail");
    expect(
      result.findings.some((finding) =>
        finding.message.includes("mcp:get_component"),
      ),
    ).toBe(true);
  });
});

describe("@agent-inspect/mcp Tag-before-write task contract", () => {
  let traceDir: string;

  beforeEach(async () => {
    resetMcpToolCallIdsForTests();
    traceDir = await mkdtemp(
      path.join(os.tmpdir(), "agent-inspect-mcp-tag-order-"),
    );
  });

  afterEach(async () => {
    await rm(traceDir, { recursive: true, force: true });
  });

  async function evaluateStrict(
    run: (client: ReturnType<typeof fixtureClient>) => Promise<unknown>,
  ) {
    const client = fixtureClient();
    await inspectRun("mcp-tag-order", () => run(client), {
      traceDir,
      silent: true,
    });
    const traceFile = (await readdir(traceDir)).find((file) =>
      file.endsWith(".jsonl"),
    );
    expect(traceFile).toBeDefined();
    const read = await openTraceFile(path.join(traceDir, traceFile!));
    return {
      strict: evaluateTraceContractRead(read, strictTagContract),
      loose: evaluateTraceContractRead(read, looseAnyTagFirstOrder),
    };
  }

  it("passes Tag then write", async () => {
    const { strict } = await evaluateStrict(async (client) => {
      await lookup(client, "Tag");
      await client.callTool({ name: "write_file", arguments: {} });
    });
    expect(strict.status).toBe("pass");
  });

  it("fails Badge then write (no Tag)", async () => {
    const { strict } = await evaluateStrict(async (client) => {
      await lookup(client, "Badge");
      await client.callTool({ name: "write_file", arguments: {} });
    });
    expect(strict.status).toBe("fail");
  });

  it("passes Badge then Tag then write", async () => {
    const { strict } = await evaluateStrict(async (client) => {
      await lookup(client, "Badge");
      await lookup(client, "Tag");
      await client.callTool({ name: "write_file", arguments: {} });
    });
    expect(strict.status).toBe("pass");
  });

  it("fails Badge then write then Tag under strict all-occurrences", async () => {
    const { strict, loose } = await evaluateStrict(async (client) => {
      await lookup(client, "Badge");
      await client.callTool({ name: "write_file", arguments: {} });
      await lookup(client, "Tag");
    });
    expect(strict.status).toBe("fail");
    // Gap demo: independent any-Tag + default first-occurrence still passes.
    expect(loose.status).toBe("pass");
  });

  it("fails write then Tag and write-only", async () => {
    const writeThenTag = await evaluateStrict(async (client) => {
      await client.callTool({ name: "write_file", arguments: {} });
      await lookup(client, "Tag");
    });
    expect(writeThenTag.strict.status).toBe("fail");

    resetMcpToolCallIdsForTests();
    await rm(traceDir, { recursive: true, force: true });
    traceDir = await mkdtemp(
      path.join(os.tmpdir(), "agent-inspect-mcp-tag-order-"),
    );

    const writeOnly = await evaluateStrict(async (client) => {
      await client.callTool({ name: "write_file", arguments: {} });
    });
    expect(writeOnly.strict.status).toBe("fail");
  });

  it("fails Tag then write then Badge under deliberately strict policy", async () => {
    const { strict } = await evaluateStrict(async (client) => {
      await lookup(client, "Tag");
      await client.callTool({ name: "write_file", arguments: {} });
      await lookup(client, "Badge");
    });
    expect(strict.status).toBe("fail");
  });

  it("fails closed when lookups lack structured argument evidence", async () => {
    const { strict } = await evaluateStrict(async (client) => {
      await client.callTool({
        name: "get_component",
        arguments: { name: "Tag" },
      });
      await client.callTool({ name: "write_file", arguments: {} });
    });
    expect(strict.status).toBe("fail");
    expect(
      strict.findings.map((finding) => finding.message).join("\n"),
    ).toContain("Structured argument evidence unavailable");
  });
});

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { wrapMcpClient } from "@agent-inspect/mcp";
import { inspectRun, step } from "agent-inspect";
import {
  defineTraceContract,
  evaluateTraceContractRead,
} from "agent-inspect/checks";
import { openTrace } from "agent-inspect/readers";

/**
 * Declined Tier-3 HITL approval recipe:
 * Proves non-execution with BOTH trace evidence and execution-side evidence:
 * - Declined run: isError=true, failed tool-result outcome, 0 driver calls,
 *   unchanged target state, and no driver step in the trace.
 * - Approved control (same driver): non-error result, 1 driver call, expected
 *   state change, and a recorded driver step in the trace.
 */

const baseTraceDir = fileURLToPath(new URL("../.agent-inspect-runs", import.meta.url));
const declinedDir = path.join(baseTraceDir, "declined");
const approvedDir = path.join(baseTraceDir, "approved");

fs.rmSync(baseTraceDir, { recursive: true, force: true });

function createFakeDriver() {
  return {
    calls: 0,
    state: {
      submitted: false,
      lastAmount: null as number | null,
    },
    async executePayment(amount: number) {
      return step(
        "driver:submitPayment",
        async () => {
          this.calls += 1;
          this.state.submitted = true;
          this.state.lastAmount = amount;
          return { submitted: true, amount };
        },
        {
          type: "tool",
          metadata: {
            layer: "execution-driver",
            amount,
          },
        },
      );
    },
  };
}

function createGatedMcpClient(
  driver: ReturnType<typeof createFakeDriver>,
  options: { approved: boolean; sessionId: string },
) {
  return wrapMcpClient(
    {
      async listTools() {
        return {
          tools: [
            {
              name: "submitPayment",
              description: "Tier-3 payment action gated by HITL approval",
            },
          ],
        };
      },
      async callTool({ name, arguments: args }) {
        if (!options.approved) {
          return {
            isError: true,
            content: [
              { type: "text", text: `approval-declined:${name}` },
            ],
          };
        }

        const amount = Number((args as { amount?: unknown } | undefined)?.amount ?? 0);
        await driver.executePayment(amount);
        return {
          isError: false,
          content: [
            { type: "text", text: `payment-submitted:${amount}` },
          ],
        };
      },
    },
    {
      serverName: "fixture-tier3-mcp-server",
      serverUrl: "http://127.0.0.1:7338",
      sessionId: options.sessionId,
    },
  );
}

const contract = defineTraceContract({
  run: { requireCompleted: true },
  tools: { required: ["submitPayment"] },
});

const driver = createFakeDriver();
const amount = 250;

// 1. Declined Tier-3 approval run
const declinedClient = createGatedMcpClient(driver, {
  approved: false,
  sessionId: "sess-mcp-declined-approval-001",
});

let declinedResponse: { isError?: boolean; content?: Array<{ type: string; text: string }> } = {};
await inspectRun(
  "mcp-declined-approval-declined",
  async () => {
    declinedResponse = (await declinedClient.callTool({
      name: "submitPayment",
      arguments: { amount },
    })) as typeof declinedResponse;
  },
  {
    silent: true,
    traceDir: declinedDir,
    metadata: {
      sessionId: "sess-mcp-declined-approval-001",
      workflowName: "mcp-declined-approval",
      approvalDecision: "declined",
    },
  },
);

const declinedRead = await openTrace({ type: "directory", path: declinedDir });
const declinedContractResult = evaluateTraceContractRead(declinedRead, contract);

assert.equal(declinedContractResult.status, "pass", "declined run contract must pass");
assert.equal(declinedResponse.isError, true, "declined callTool must return isError: true");
assert.equal(driver.calls, 0, "declined run must make zero driver calls");
assert.deepEqual(
  driver.state,
  { submitted: false, lastAmount: null },
  "declined run must leave driver state unchanged",
);
const declinedOutcome = declinedRead.events.find(
  (event) =>
    event.kind === "OUTCOME" &&
    event.name === "mcp:submitPayment:tool-result",
);
assert.ok(declinedOutcome, "wrapMcpClient must record tool-result outcome on isError: true");
assert.equal(
  (declinedOutcome.attributes as Record<string, unknown> | undefined)?.outcomeStatus,
  "failed",
  "recorded tool-result outcome must have failed status",
);
const declinedDriverSteps = declinedRead.events.filter(
  (event) => event.kind === "TOOL" && event.name === "driver:submitPayment",
);
assert.equal(
  declinedDriverSteps.length,
  0,
  "declined run must contain zero driver execution steps",
);
const declinedSummary = {
  contract: declinedContractResult.status,
  isError: declinedResponse.isError === true,
  driverCalls: driver.calls,
  stateChanged: driver.state.submitted,
  driverSteps: declinedDriverSteps.length,
};

// 2. Approved control run (same driver instance)
const approvedClient = createGatedMcpClient(driver, {
  approved: true,
  sessionId: "sess-mcp-declined-approval-002",
});

let approvedResponse: { isError?: boolean; content?: Array<{ type: string; text: string }> } = {};
await inspectRun(
  "mcp-declined-approval-approved",
  async () => {
    approvedResponse = (await approvedClient.callTool({
      name: "submitPayment",
      arguments: { amount },
    })) as typeof approvedResponse;
  },
  {
    silent: true,
    traceDir: approvedDir,
    metadata: {
      sessionId: "sess-mcp-declined-approval-002",
      workflowName: "mcp-declined-approval",
      approvalDecision: "approved",
    },
  },
);

const approvedRead = await openTrace({ type: "directory", path: approvedDir });
const approvedContractResult = evaluateTraceContractRead(approvedRead, contract);

assert.equal(approvedContractResult.status, "pass", "approved control contract must pass");
assert.equal(approvedResponse.isError, false, "approved control must not set isError");
assert.equal(driver.calls, 1, "approved control must call the same driver exactly once");
assert.deepEqual(
  driver.state,
  { submitted: true, lastAmount: amount },
  "approved control must apply the expected state change",
);
const approvedDriverSteps = approvedRead.events.filter(
  (event) => event.kind === "TOOL" && event.name === "driver:submitPayment",
);
assert.equal(
  approvedDriverSteps.length,
  1,
  "approved control must record exactly one driver execution step",
);

console.log("MCP declined-approval recipe complete");
console.log(
  `Declined run: contract=${declinedSummary.contract} isError=${declinedSummary.isError} driverCalls=${declinedSummary.driverCalls} stateChanged=${declinedSummary.stateChanged} driverSteps=${declinedSummary.driverSteps}`,
);
console.log(
  `Approved control: contract=${approvedContractResult.status} isError=${approvedResponse.isError === true} driverCalls=${driver.calls} stateChanged=${driver.state.submitted} driverSteps=${approvedDriverSteps.length}`,
);
console.log("Proof combines wrapMcpClient outcome evidence with execution-side checks.");

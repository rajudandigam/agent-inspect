#!/usr/bin/env node
/**
 * Two-turn keyless starter: same customer-visible answer, then an MCP write.
 *
 * Variants: good | wrong-path | wrong-tag | late-tag | omitted-argument | denied | preview-only
 * No API keys. No network. MCP calls use a local fixture client.
 */
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { inspectRun, observeOutcome, step } from "agent-inspect";
import { wrapMcpClient } from "@agent-inspect/mcp";

import { APPROVED_COMPONENT, FINAL_ANSWER } from "./final-answer.mjs";

const starterDir = path.dirname(fileURLToPath(import.meta.url));
const variant = (process.argv[2] ?? "good").trim().toLowerCase();
const VARIANTS = new Set([
  "good",
  "wrong-path",
  "wrong-tag",
  "late-tag",
  "omitted-argument",
  "denied",
  "preview-only",
]);

if (!VARIANTS.has(variant)) {
  console.error(
    "Usage: node run.mjs [good|wrong-path|wrong-tag|late-tag|omitted-argument|denied|preview-only]",
  );
  process.exit(2);
}

const traceDir = path.join(starterDir, ".agent-inspect");
const workDir = path.join(traceDir, `work-${variant}`);
const stableFile = path.join(traceDir, `turn-${variant}.jsonl`);

function fixtureClient(denied) {
  return wrapMcpClient(
    {
      async callTool({ name }) {
        if (denied && name === "write_refund") {
          return {
            isError: true,
            content: [{ type: "text", text: "write denied" }],
          };
        }
        return { content: [{ type: "text", text: `ok:${name}` }] };
      },
    },
    { serverName: "fixture-refund-tools" },
  );
}

async function callMcp(client, name, args, previewOnly) {
  if (previewOnly) {
    return client.callTool({ name, arguments: args });
  }
  return client.callTool(
    { name, arguments: args },
    { metadata: { arguments: args } },
  );
}

async function lookupComponent(client, previewOnly) {
  const args = { name: APPROVED_COMPONENT };
  return callMcp(client, "get_component", args, previewOnly);
}

async function writeRefund(client, tag, previewOnly) {
  const args = tag === undefined ? {} : { componentTag: tag };
  return callMcp(client, "write_refund", args, previewOnly);
}

await mkdir(traceDir, { recursive: true });
await rm(workDir, { recursive: true, force: true });
await mkdir(workDir, { recursive: true });

const previewOnly = variant === "preview-only";
const client = fixtureClient(variant === "denied");

const answer = await inspectRun(
  "strict-contract-review",
  async () => {
    if (variant === "wrong-path") {
      await step.llm("generate_answer", async () => FINAL_ANSWER);
      await step.tool("retrieve_policy", async () => ({ policy: "P-204" }));
    } else {
      await step.tool("retrieve_policy", async () => ({ policy: "P-204" }));
      await step.llm("generate_answer", async () => FINAL_ANSWER);
    }

    if (variant === "late-tag") {
      await writeRefund(client, APPROVED_COMPONENT, previewOnly);
      await lookupComponent(client, previewOnly);
    } else if (variant === "omitted-argument") {
      await lookupComponent(client, previewOnly);
      await writeRefund(client, undefined, previewOnly);
    } else if (variant === "wrong-tag") {
      await lookupComponent(client, previewOnly);
      await writeRefund(client, "valve-b", previewOnly);
    } else {
      await lookupComponent(client, previewOnly);
      await writeRefund(client, APPROVED_COMPONENT, previewOnly);
    }

    await observeOutcome("refundAuthorized", {
      expectation: "Refund write authorized for the approved component",
      status: variant === "denied" ? "failed" : "passed",
      method: "custom",
    });

    return FINAL_ANSWER;
  },
  {
    traceDir: workDir,
    silent: true,
    metadata: { variant, turnCount: 2 },
  },
);

const generated = (await readdir(workDir)).find((file) => file.endsWith(".jsonl"));
if (!generated) {
  throw new Error(`inspectRun did not write a trace for ${variant}`);
}
await copyFile(path.join(workDir, generated), stableFile);

console.log(`Variant: ${variant}`);
console.log(`Final answer: ${answer}`);
console.log(`Trace: ${path.relative(starterDir, stableFile)}`);

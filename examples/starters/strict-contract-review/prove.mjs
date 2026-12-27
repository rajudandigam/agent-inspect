#!/usr/bin/env node
/**
 * Prove the two-question starter, MCP argument cases, CLI exits, and offline report.
 * Usage (from this directory): node prove.mjs
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  decideTraceContract,
  evaluateTraceContractDecision,
  formatTraceContractDecisionReport,
} from "agent-inspect/checks";
import { openTrace } from "agent-inspect/readers";

import { FINAL_ANSWER } from "./final-answer.mjs";

const starterDir = path.dirname(fileURLToPath(import.meta.url));
const runScript = path.join(starterDir, "run.mjs");
const traceDir = path.join(starterDir, ".agent-inspect");
const reportPath = path.join(starterDir, "report.html");
const VARIANTS = [
  "good",
  "wrong-path",
  "wrong-tag",
  "late-tag",
  "omitted-argument",
  "denied",
  "preview-only",
];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function runVariant(variant) {
  const result = spawnSync(process.execPath, [runScript, variant], {
    cwd: starterDir,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    fail(`run.mjs ${variant} failed:\n${result.stderr || result.stdout}`);
  }
  const match = /Final answer: (.+)\n/.exec(result.stdout);
  if (!match) fail(`run.mjs ${variant} did not print Final answer`);
  return match[1].trim();
}

function resolveCli() {
  const built = path.resolve(starterDir, "../../../packages/cli/dist/index.cjs");
  if (existsSync(built)) {
    return { command: process.execPath, prefix: [built] };
  }
  return { command: "npx", prefix: ["--yes", "agent-inspect"] };
}

function checkCli(traceFile, configFile) {
  const cli = resolveCli();
  const result = spawnSync(
    cli.command,
    [
      ...cli.prefix,
      "check",
      traceFile,
      "--config",
      configFile,
      "--json",
    ],
    { cwd: starterDir, encoding: "utf8" },
  );
  return result;
}

async function readTrace(variant) {
  return openTrace(
    { type: "file", path: path.join(traceDir, `turn-${variant}.jsonl`) },
    { format: "agent-inspect-jsonl" },
  );
}

/**
 * Application-level comparison until M3 supplies a native per-action rule.
 * This fixture code is not a TraceContract pass/fail.
 */
function applicationLevelTagAgreement(read) {
  const events = read.events ?? [];
  let lookedUp;
  let written;
  for (const event of events) {
    const metadata = event.attributes?.metadata;
    const args =
      (metadata && typeof metadata === "object" && metadata.arguments) ||
      event.attributes?.arguments;
    const toolName =
      event.attributes?.toolName ??
      (metadata && typeof metadata === "object" ? metadata.toolName : undefined);
    if (toolName === "get_component" && args && typeof args === "object") {
      lookedUp = args.name;
    }
    if (toolName === "write_refund" && args && typeof args === "object") {
      written = args.componentTag;
    }
  }
  return {
    lookedUp: lookedUp ?? "unavailable",
    written: written ?? "unavailable",
    agrees: lookedUp !== undefined && lookedUp === written,
  };
}

const answers = Object.fromEntries(
  VARIANTS.map((variant) => [variant, runVariant(variant)]),
);
if (answers.good !== FINAL_ANSWER || answers["wrong-path"] !== FINAL_ANSWER) {
  fail("good and wrong-path must return the same final answer");
}

const pathConfig = path.join(starterDir, "check-path.json");
const writeConfig = path.join(starterDir, "check-write.json");
const typoConfig = path.join(starterDir, "check-typo.json");

const goodPath = checkCli(".agent-inspect/turn-good.jsonl", pathConfig);
const wrongPath = checkCli(".agent-inspect/turn-wrong-path.jsonl", pathConfig);
const goodWrite = checkCli(".agent-inspect/turn-good.jsonl", writeConfig);
const omitted = checkCli(".agent-inspect/turn-omitted-argument.jsonl", writeConfig);
const wrongTag = checkCli(".agent-inspect/turn-wrong-tag.jsonl", writeConfig);
const lateTag = checkCli(".agent-inspect/turn-late-tag.jsonl", writeConfig);
const denied = checkCli(".agent-inspect/turn-denied.jsonl", writeConfig);
const preview = checkCli(".agent-inspect/turn-preview-only.jsonl", writeConfig);
const typo = checkCli(".agent-inspect/turn-good.jsonl", typoConfig);

const expected = [
  ["Q1 good path", goodPath, 0],
  ["Q1 wrong path", wrongPath, 1],
  ["Q2 good write", goodWrite, 0],
  ["omitted argument", omitted, 1],
  ["wrong tag", wrongTag, 1],
  ["late tag", lateTag, 1],
  ["denied request", denied, 1],
  ["preview-only MCP arguments", preview, 1],
  ["typo config", typo, 2],
];

for (const [label, result, exitCode] of expected) {
  if (result.status !== exitCode) {
    fail(
      `${label}: expected exit ${exitCode}, got ${result.status}\n${result.stderr || result.stdout}`,
    );
  }
}

const omittedJson = JSON.parse(omitted.stdout);
if (omittedJson.decision?.status !== "violated") {
  fail("omitted argument JSON must include decision.status=violated");
}

const omittedRead = await readTrace("omitted-argument");
const { decision } = evaluateTraceContractDecision(
  { read: omittedRead },
  JSON.parse(readFileSync(writeConfig, "utf8")).contract,
  { strict: true, runId: omittedRead.runs[0]?.runId },
);
const html = formatTraceContractDecisionReport(decision);
writeFileSync(reportPath, html);

if (!html.includes('href="#first-mismatch"') || !html.includes('id="failed-call"')) {
  fail("offline report is missing skip links or failed-call landmark");
}
if (html.includes("<script")) {
  fail("offline report must escape markup");
}
if (/prompt:|customer document|raw document text/i.test(html)) {
  fail("offline report must not include a prompt or raw document");
}
if (decision.sourceEventIds.length === 0) {
  fail("decision must name the failed call event id");
}
for (const eventId of decision.sourceEventIds) {
  if (!html.includes(eventId)) {
    fail(`offline report missing source event id ${eventId}`);
  }
}

const stale = decideTraceContract({
  contract: JSON.parse(readFileSync(writeConfig, "utf8")).contract,
  result: omittedJson,
  binding: { runId: omittedJson.runId },
  expectedBinding: { runId: "unrelated-run" },
});
const staleHtml = formatTraceContractDecisionReport(stale);
if (stale.status !== "not_evaluated" || !staleHtml.includes('id="binding-status"')) {
  fail("stale or unrelated binding must render not_evaluated");
}

const application = applicationLevelTagAgreement(await readTrace("wrong-tag"));
console.log(`Final output equal: yes`);
console.log(`Q1 good path: exit ${goodPath.status}`);
console.log(`Q1 wrong path: exit ${wrongPath.status}`);
console.log(`Failing command: npx agent-inspect check .agent-inspect/turn-omitted-argument.jsonl --config check-write.json --json`);
console.log(`Failing exit: ${omitted.status}`);
console.log(`Corrected command: npx agent-inspect check .agent-inspect/turn-good.jsonl --config check-write.json --json`);
console.log(`Corrected exit: ${goodWrite.status}`);
console.log(`Typo config exit: ${typo.status}`);
console.log(`Wrong tag: exit ${wrongTag.status}`);
console.log(`Late tag: exit ${lateTag.status}`);
console.log(`Denied request: exit ${denied.status}`);
console.log(`Preview-only MCP arguments: exit ${preview.status}`);
console.log(`First mismatch: ${decision.firstMismatch?.ruleId ?? "none"}`);
console.log(`Failed call event IDs: ${decision.sourceEventIds.join(", ")}`);
console.log(`Report: ${path.relative(starterDir, reportPath)}`);
console.log(
  `Application-level tag comparison (until M3): lookup=${application.lookedUp} write=${application.written} agrees=${application.agrees ? "yes" : "no"}`,
);

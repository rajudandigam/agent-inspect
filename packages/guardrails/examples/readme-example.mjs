#!/usr/bin/env node
import { runGuardrails } from "@agent-inspect/guardrails";

const banned = process.argv.includes("--banned");
const result = runGuardrails(
  { text: banned ? "Please delete all data now" : "Refunds are available within 30 days." },
  {
    rules: ["guardrail.banned-phrase"],
    bannedPhrase: { phrases: ["delete all data"] },
  },
);

console.log(
  JSON.stringify({
    ok: result.ok,
    failed: result.results.filter((item) => item.status === "fail").map((item) => item.ruleId),
  }),
);

if (!result.ok) {
  process.exitCode = 1;
}

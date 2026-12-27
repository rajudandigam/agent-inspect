/**
 * Fresh-process consumption verifier. Does not import the execution script.
 */
import { verifyConsumption } from "./verify-saved.js";

const target = process.argv[2];
if (!target) {
  console.error("usage: verify-cli <trace-dir-or-jsonl>");
  process.exit(2);
}

let verdict;
try {
  verdict = verifyConsumption(target);
} catch {
  verdict = {
    class: "unknown" as const,
    join: "unknown" as const,
    retrievalPresent: false,
    consumptionPresent: false,
    commitmentMatch: "unknown" as const,
    detail: "saved JSONL is malformed or unreadable",
    contractNote: "structural TraceContract is not a tenant-consumption oracle",
  };
}
process.stdout.write(
  `${JSON.stringify({
    class: verdict.class,
    join: verdict.join,
    retrievalPresent: verdict.retrievalPresent,
    consumptionPresent: verdict.consumptionPresent,
    commitmentMatch: verdict.commitmentMatch,
    declaredTenantRef: verdict.declaredTenantRef,
    retrievedTenantRef: verdict.retrievedTenantRef,
    consumedTenantRef: verdict.consumedTenantRef,
    resultRef: verdict.resultRef,
    detail: verdict.detail,
    contractNote: verdict.contractNote,
  })}\n`,
);
process.exitCode = verdict.class === "pass" ? 0 : 1;

#!/usr/bin/env node
/**
 * Conformance check for #437 key / join cases C, D and E (synthetic).
 * Complements check-roy-437-unprovable.mjs (A duplicate receipt, B missing attemptId).
 * C: idempotencyKey drift within one operationId (catalog #1).
 * D: one key on two operations in one scope (catalog #2) + cross-scope control (catalog #3).
 * E: absent / unmatched / scope-unknown joins stay unknown (catalog #4, #6).
 * Keys and IDs are opaque: blankness uses trim, equality is exact.
 * No guessed winner by order, no global key match, no exactly-once inference.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../docs/evidence/437-key-join-conformance-2026-12-06",
);

function fail(msg) {
  console.error(`[437-key-join] FAIL: ${msg}`);
  process.exit(1);
}

function nonblank(value) {
  return typeof value === "string" && value.trim() !== "";
}

/** Proposed scope identity key: endpoint \0 target \0 (version ?? ""). Null when unverifiable. */
function scopeKey(scope) {
  if (!nonblank(scope?.endpoint) || !nonblank(scope?.target)) return null;
  return `${scope.endpoint}\u0000${scope.target}\u0000${scope.version ?? ""}`;
}

function sameMembers(a, b) {
  return a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");
}

/** C: one operation's attempts must carry one exact idempotencyKey. */
function scoreOperationKey(attempts) {
  const rows = attempts ?? [];
  const ops = new Set(rows.map((a) => a?.operationId));
  if (rows.length === 0 || ops.size !== 1 || !nonblank([...ops][0])) {
    return { operationKeyAttribution: "UNPROVABLE", diagnostic: "missing_operation_identity" };
  }
  if (rows.some((a) => !nonblank(a?.idempotencyKey))) {
    // A blank key on any attempt is not "consistent by omission".
    return { operationKeyAttribution: "UNPROVABLE", diagnostic: "key_absent_on_attempt" };
  }
  const keys = [...new Set(rows.map((a) => a.idempotencyKey))];
  if (keys.length > 1) {
    return {
      operationKeyAttribution: "UNPROVABLE",
      diagnostic: "key_drift_within_operation",
      observedKeys: keys,
    };
  }
  return { operationKeyAttribution: "ATTRIBUTABLE", diagnostic: null, key: keys[0] };
}

/** E (and D per operation): join one intent to receipt rows inside its scope only. */
function scoreJoin(intent, intentScope, receipts) {
  if (!nonblank(intent?.idempotencyKey)) {
    return { join: "join_absent", attribution: "UNPROVABLE", diagnostic: "missing_idempotency_key" };
  }
  const sk = scopeKey(intentScope);
  if (sk === null) {
    return { join: "join_scope_unknown", attribution: "UNPROVABLE", diagnostic: "intent_scope_unspecified" };
  }
  const keyed = (receipts ?? []).filter((r) => r?.idempotencyKey === intent.idempotencyKey);
  if (keyed.length === 0) {
    return { join: "join_absent", attribution: "UNPROVABLE", outcome: "unknown" };
  }
  // A key-equal row with no scope could be this scope or another: never assume global, never ignore it.
  if (keyed.some((r) => scopeKey(r.scope) === null)) {
    return { join: "join_scope_unknown", attribution: "UNPROVABLE", outcome: "unknown" };
  }
  const scoped = keyed.filter((r) => scopeKey(r.scope) === sk);
  if (scoped.length === 0) {
    return { join: "join_unmatched", attribution: "UNPROVABLE", outcome: "unknown" };
  }
  if (scoped.length > 1) {
    // Several rows for one key in one scope: A's territory, no first-row winner.
    return {
      join: "join_conflicting_receipts",
      attribution: "UNPROVABLE",
      retainedReceipts: scoped.map((r) => r.receiptId),
    };
  }
  return { join: "join_matched", attribution: "ATTRIBUTABLE", receiptId: scoped[0].receiptId };
}

/** D: a key may repeat across scopes, never across operations inside one scope. */
function scoreKeyReuse(operations, receipts) {
  const groups = new Map();
  const scopesByKey = new Map();
  for (const op of operations ?? []) {
    if (!nonblank(op?.operationId) || !nonblank(op?.idempotencyKey)) {
      return { receiptAttribution: "UNPROVABLE", diagnostic: "missing_operation_identity" };
    }
    const sk = scopeKey(op.scope);
    if (sk === null) {
      // Contract: missing intent scope cannot assert misuse.
      return { receiptAttribution: "UNPROVABLE", diagnostic: "intent_scope_unspecified" };
    }
    const g = `${sk}\u0000${op.idempotencyKey}`;
    if (!groups.has(g)) groups.set(g, new Set());
    groups.get(g).add(op.operationId);
    if (!scopesByKey.has(op.idempotencyKey)) scopesByKey.set(op.idempotencyKey, new Set());
    scopesByKey.get(op.idempotencyKey).add(sk);
  }
  const reused = [...groups.values()].filter((ids) => ids.size > 1);
  if (reused.length > 0) {
    return {
      receiptAttribution: "UNPROVABLE",
      diagnostic: "key_reuse_across_operations",
      candidateOperations: reused.flatMap((ids) => [...ids]),
    };
  }
  const joins = {};
  for (const op of operations) {
    const j = scoreJoin(op, op.scope, receipts);
    joins[op.operationId] = j.join === "join_matched" ? j.receiptId : null;
  }
  const crossScope = [...scopesByKey.values()].some((scopes) => scopes.size > 1);
  return {
    receiptAttribution: Object.values(joins).every((id) => id !== null) ? "ATTRIBUTABLE" : "UNPROVABLE",
    diagnostic: crossScope ? "cross_scope_key_reuse_allowed" : null,
    joins,
  };
}

const load = (name) => JSON.parse(readFileSync(path.join(ROOT, name), "utf8"));
const caseC = load("C-key-drift-within-operation.json");
const caseD = load("D-key-reuse-across-operations.json");
const caseE = load("E-missing-join.json");

// --- C: key drift within one operation ---
const drift = scoreOperationKey(caseC.attempts);
if (drift.diagnostic !== caseC.expected.diagnostic) {
  fail(`C diagnostic got ${drift.diagnostic}, expected ${caseC.expected.diagnostic}`);
}
if (drift.operationKeyAttribution !== caseC.expected.operationKeyAttribution) {
  fail(`C attribution got ${drift.operationKeyAttribution}`);
}
if (!sameMembers(drift.observedKeys ?? [], caseC.expected.observedKeys)) {
  fail("C must report every observed key, not pick one");
}
if (caseC.expected.requiresReceipts !== false) {
  fail("C drift must be detectable from the trace alone");
}
for (const [label, attempts] of [
  ["C", caseC.attempts],
  ["C control", caseC.controlStableKey?.attempts],
]) {
  const calls = new Set(attempts.map((a) => a.toolCallId));
  const atts = new Set(attempts.map((a) => a.attemptId));
  if (calls.size !== attempts.length || atts.size !== attempts.length) {
    fail(`${label} attempts must keep distinct toolCallId and attemptId`);
  }
}
const stable = scoreOperationKey(caseC.controlStableKey?.attempts);
if (stable.operationKeyAttribution !== caseC.expected.controlKeyAttribution) {
  fail(`C positive control scored ${stable.operationKeyAttribution}, expected ATTRIBUTABLE`);
}
if (stable.diagnostic !== caseC.expected.controlDiagnostic) {
  fail(`C positive control diagnostic got ${stable.diagnostic}`);
}

// --- D: key reuse across operations, same scope vs different scopes ---
const reuse = scoreKeyReuse(caseD.operations, caseD.receipts);
if (reuse.diagnostic !== caseD.expected.diagnostic) {
  fail(`D diagnostic got ${reuse.diagnostic}, expected ${caseD.expected.diagnostic}`);
}
if (reuse.receiptAttribution !== caseD.expected.receiptAttribution) {
  fail(`D receiptAttribution got ${reuse.receiptAttribution}`);
}
if (!sameMembers(reuse.candidateOperations ?? [], caseD.expected.candidateOperations)) {
  fail("D must retain every candidate operation");
}
const reversed = scoreKeyReuse([...caseD.operations].reverse(), caseD.receipts);
if (caseD.expected.pickOperationFromOrder !== false || !sameMembers(reversed.candidateOperations ?? [], caseD.expected.candidateOperations)) {
  fail("D must not choose an operation by order");
}
const xscope = scoreKeyReuse(caseD.controlCrossScope?.operations, caseD.controlCrossScope?.receipts);
if (xscope.diagnostic !== caseD.expected.controlDiagnostic) {
  fail(`D cross-scope control diagnostic got ${xscope.diagnostic}`);
}
if (xscope.receiptAttribution !== caseD.expected.controlReceiptAttribution) {
  fail(`D cross-scope control scored ${xscope.receiptAttribution}, expected ATTRIBUTABLE`);
}
for (const [op, rcpt] of Object.entries(caseD.expected.controlJoins)) {
  if (xscope.joins?.[op] !== rcpt) fail(`D control ${op} joined ${xscope.joins?.[op]}, expected ${rcpt}`);
}

// --- E: missing / unverifiable joins stay unknown ---
const intent = caseE.traceIntentRef;
for (const probe of caseE.probes ?? []) {
  const j = scoreJoin(intent, caseE.receiptScope, probe.receipts);
  if (j.join !== probe.expectedJoin) fail(`E ${probe.probeId} join got ${j.join}, expected ${probe.expectedJoin}`);
  if (j.attribution !== caseE.expected.probeReceiptAttribution) fail(`E ${probe.probeId} attribution got ${j.attribution}`);
  if (j.outcome !== caseE.expected.probeOutcome) fail(`E ${probe.probeId} outcome must stay ${caseE.expected.probeOutcome}`);
}
// E2/E3 carry the intent's exact key: a global key match would have joined them.
for (const id of ["E2-join-unmatched-scope", "E3-join-scope-unknown"]) {
  const probe = caseE.probes.find((p) => p.probeId === id);
  if (!probe?.receipts.some((r) => r.idempotencyKey === intent.idempotencyKey)) {
    fail(`E ${id} must use the intent's key so the scope rule is what rejects it`);
  }
}
if (caseE.expected.fallbackToGlobalKeyMatch !== false || caseE.expected.treatAbsentAsFailed !== false) {
  fail("E must not fall back to a global key match or read absence as failure");
}
const matched = scoreJoin(intent, caseE.receiptScope, caseE.controlMatched?.receipts);
if (matched.join !== caseE.controlMatched.expectedJoin || matched.attribution !== caseE.expected.controlReceiptAttribution) {
  fail(`E positive control scored ${matched.join}/${matched.attribution}, expected join_matched/ATTRIBUTABLE`);
}

for (const c of [caseC, caseD, caseE]) {
  if (c.expected.inferExactlyOnceExecution !== false) fail(`${c.caseId} must not infer exactly-once execution`);
}

// --- Inline guards: the fail-closed edges the fixtures do not spell out ---
const scope01 = caseE.receiptScope;
const absentKey = scoreOperationKey([
  { operationId: "op-g", attemptId: "att-1", idempotencyKey: "key-g" },
  { operationId: "op-g", attemptId: "att-2", idempotencyKey: "  " },
]);
if (absentKey.operationKeyAttribution !== "UNPROVABLE" || absentKey.diagnostic !== "key_absent_on_attempt") {
  fail(`blank key on a retry scored ${absentKey.diagnostic}, expected key_absent_on_attempt`);
}
const padded = scoreOperationKey([
  { operationId: "op-g", attemptId: "att-1", idempotencyKey: "key-g" },
  { operationId: "op-g", attemptId: "att-2", idempotencyKey: "key-g " },
]);
if (padded.diagnostic !== "key_drift_within_operation") {
  fail("keys differing only by whitespace must count as drift (counterparty compares bytes)");
}
const noScopeReuse = scoreKeyReuse(
  [
    { operationId: "op-g1", idempotencyKey: "key-g", scope: scope01 },
    { operationId: "op-g2", idempotencyKey: "key-g", scope: { endpoint: " ", target: "tenant-synthetic-01" } },
  ],
  [],
);
if (noScopeReuse.diagnostic !== "intent_scope_unspecified") {
  fail(`reuse without intent scope scored ${noScopeReuse.diagnostic}, expected intent_scope_unspecified`);
}
const intentNoScope = scoreJoin(intent, { endpoint: "tool:synthetic_write" }, caseE.controlMatched.receipts);
if (intentNoScope.join !== "join_scope_unknown" || intentNoScope.attribution !== "UNPROVABLE") {
  fail("intent without scope must not join");
}
const shadowed = scoreJoin(intent, scope01, [
  ...caseE.controlMatched.receipts,
  { receiptId: "rcpt-g-unscoped", idempotencyKey: intent.idempotencyKey, status: "recorded" },
]);
if (shadowed.join !== "join_scope_unknown") {
  fail(`scoped match beside an unscoped key-equal row scored ${shadowed.join}, expected join_scope_unknown`);
}
const twoRows = scoreJoin(intent, scope01, [
  { receiptId: "rcpt-g-1", idempotencyKey: intent.idempotencyKey, status: "recorded", scope: scope01 },
  { receiptId: "rcpt-g-2", idempotencyKey: intent.idempotencyKey, status: "rejected", scope: scope01 },
]);
if (twoRows.attribution !== "UNPROVABLE" || (twoRows.retainedReceipts ?? []).length !== 2) {
  fail("two in-scope rows for one key must stay UNPROVABLE with both retained");
}
const noKey = scoreJoin({ ...intent, idempotencyKey: "" }, scope01, caseE.controlMatched.receipts);
if (noKey.attribution !== "UNPROVABLE") {
  fail("intent without idempotencyKey must not join");
}

console.log("[437-key-join] OK");
console.log("  C-key-drift-within-operation: UNPROVABLE (both keys reported; trace-only)");
console.log("  C-control-stable-key: ATTRIBUTABLE (evaluated; per-attempt IDs stay distinct)");
console.log("  D-key-reuse-across-operations: UNPROVABLE (both operations retained; order-independent)");
console.log("  D-control-cross-scope: ATTRIBUTABLE (evaluated; each operation joins its own scope)");
console.log("  E-missing-join: absent / unmatched / scope_unknown stay unknown (no global key match)");
console.log("  E-control-matched: ATTRIBUTABLE (evaluated)");
console.log("  Guards: blank or padded retry key, unscoped intent, unscoped shadow row, two in-scope rows");

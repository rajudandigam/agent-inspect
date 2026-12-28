import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import {
  decideTraceContract,
  defineTraceContract,
  evaluateTraceContract,
  evaluateTraceContractDecision,
  formatTraceContractDecisionReport,
  validateTraceContractDeclaration,
} from "../../src/checks/index.js";
import type { TraceContractPrerequisiteRule } from "../../src/checks/index.js";
import { evaluatePrerequisites } from "../../src/checks/prerequisite.js";
import { openTraceFile, openTraceText } from "../../src/readers/index.js";
import type { PersistedInspectEvent } from "../../src/types/persisted-inspect-event.js";
import {
  approvalCase,
  approvalEvent,
  approvalRule,
  corpusEvent,
  corpusJsonl,
  corpusRun,
  corpusTime,
  prerequisiteCorpus,
  repairCorpusCase,
  retrievalCase,
  retrievalRule,
  writeEvent,
} from "../fixtures/prerequisite-corpus.js";

const directory = mkdtempSync(path.join(tmpdir(), "agent-inspect-prerequisite-"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

async function evaluate(
  events: PersistedInspectEvent[],
  rule: TraceContractPrerequisiteRule = approvalRule,
) {
  const read = await openTraceText(corpusJsonl(events));
  return evaluateTraceContractDecision(
    { read },
    { steps: { prerequisite: rule } },
    { strict: true },
  );
}

function reasons(result: Awaited<ReturnType<typeof evaluate>>["result"]): string[] {
  return result.findings
    .filter((finding) => finding.prerequisite !== undefined)
    .map((finding) => finding.prerequisite!.reasonCode);
}

function chronologicalReasons(
  result: Awaited<ReturnType<typeof evaluate>>["result"],
  events: PersistedInspectEvent[],
): string[] {
  const order = new Map(events.map((event, index) => [event.eventId, index]));
  return result.findings
    .filter((finding) => finding.prerequisite !== undefined)
    .sort(
      (a, b) =>
        (order.get(a.evidence[0]?.eventId ?? "") ?? 0) -
        (order.get(b.evidence[0]?.eventId ?? "") ?? 0),
    )
    .map((finding) => finding.prerequisite!.reasonCode);
}

describe("per-action prerequisite corpus", () => {
  it.each(prerequisiteCorpus())("$id evaluates the saved and in-memory trace", async (item) => {
    const file = path.join(directory, `${item.id}.jsonl`);
    writeFileSync(file, corpusJsonl(item.events));
    const reopened = await openTraceFile(file);
    const memory = { ...structuredClone(reopened), events: structuredClone(item.events), sourceFiles: [] };
    const before = structuredClone(memory.events);

    for (const read of [memory, reopened]) {
      const { result, decision } = evaluateTraceContractDecision(
        { read },
        item.contract,
        { strict: true },
      );
      expect(result.diagnostics).toEqual([]);
      expect(decision.status).toBe(item.expected.status);
      expect(chronologicalReasons(result, item.events)).toEqual(item.expected.reasons);
      expect(result.ok).toBe(item.expected.status === "satisfied");
    }
    expect(memory.events).toEqual(before);

    if (item.expected.status !== "satisfied") {
      const repaired = await openTraceText(corpusJsonl(repairCorpusCase(item)));
      const again = evaluateTraceContractDecision({ read: repaired }, item.contract, {
        strict: true,
      });
      expect(again.decision.status).toBe("satisfied");
      expect(reasons(again.result)).toEqual(["prerequisite_matched", "prerequisite_matched"]);
    }
  });

  it("contains five satisfied, seven violated, and four insufficient rows", async () => {
    const counts = { satisfied: 0, violated: 0, insufficient_evidence: 0 };
    for (const item of prerequisiteCorpus()) {
      const read = await openTraceText(corpusJsonl(item.events));
      const { decision } = evaluateTraceContractDecision({ read }, item.contract);
      if (
        decision.status === "satisfied" ||
        decision.status === "violated" ||
        decision.status === "insufficient_evidence"
      ) {
        counts[decision.status] += 1;
      }
    }
    expect(counts).toEqual({ satisfied: 5, violated: 7, insufficient_evidence: 4 });
  });

  it.each(["R2", "A6"])("does not infer absence for %s without coverage", async (id) => {
    const item = prerequisiteCorpus().find((entry) => entry.id === id)!;
    const events = structuredClone(item.events);
    events[0] = corpusRun("none");
    const rule = item.contract.steps!.prerequisite!;
    const missing = await evaluate(events, rule);
    expect(missing.decision.status).toBe("insufficient_evidence");
    expect(reasons(missing.result)).toContain("coverage_incomplete");

    events[0] = corpusRun("partial");
    expect((await evaluate(events, rule)).decision.status).toBe("insufficient_evidence");

    const recorded = await evaluate(events, { ...rule, absence: "recorded" });
    expect(recorded.decision.status).toBe("violated");
    expect(
      recorded.result.findings.some((finding) =>
        finding.message.includes("limited to the recorded events"),
      ),
    ).toBe(true);
  });
});

describe("per-action prerequisite controls", () => {
  const cached: TraceContractPrerequisiteRule = {
    ...retrievalRule,
    cache: { kind: "LOGIC", name: "cache_hit", status: "ok", freshUntil: "attributes.freshUntil" },
  };

  function cacheTrace(deadline: number): PersistedInspectEvent[] {
    const events = retrievalCase("R1");
    const lookup = events.find((event) => event.eventId === "lookup-2")!;
    lookup.kind = "LOGIC";
    lookup.name = "cache_hit";
    lookup.attributes!.freshUntil = corpusTime(deadline);
    return events;
  }

  it("accepts only explicitly allowed, scoped, fresh cache entries", async () => {
    const fresh = await evaluate(cacheTrace(14), cached);
    expect(fresh.decision.status).toBe("satisfied");
    expect(reasons(fresh.result)).toContain("cache_matched");

    const stale = await evaluate(cacheTrace(12), cached);
    expect(stale.decision.status).toBe("violated");
    expect(reasons(stale.result)).toContain("cache_stale");

    expect((await evaluate(cacheTrace(14), retrievalRule)).decision.status).toBe("violated");

    const otherTurn = cacheTrace(14);
    otherTurn.find((event) => event.eventId === "lookup-2")!.attributes!.turn = 3;
    expect((await evaluate(otherTurn, cached)).decision.status).toBe("violated");
  });

  it("deduplicates callback delivery without creating another grant", async () => {
    const events = approvalCase("A1");
    events.push(structuredClone(events[1]!));
    events.push(approvalEvent("A", 9, {}, "approve-A-redelivery"));
    expect((await evaluate(events)).decision.status).toBe("satisfied");

    events.push(writeEvent("A", 12));
    const reused = await evaluate(events);
    expect(reused.decision.status).toBe("violated");
    expect(reasons(reused.result)).toContain("prerequisite_reused");
  });

  it("reports multiple eligible grants and accepts an explicit link", async () => {
    const events = [
      corpusRun(),
      approvalEvent("A", 1),
      approvalEvent("A", 3, { grantId: "grant-A-2" }, "approve-A-2"),
      writeEvent("A", 5),
    ];
    const ambiguous = await evaluate(events);
    expect(ambiguous.decision.status).toBe("insufficient_evidence");
    expect(reasons(ambiguous.result)).toEqual(["ambiguous_prerequisite"]);

    events[3]!.attributes!.grantId = "grant-A-2";
    const linked = await evaluate(events, {
      ...approvalRule,
      link: { action: "attributes.grantId", prerequisite: "attributes.grantId" },
    });
    expect(linked.decision.status).toBe("satisfied");
    expect(linked.result.findings[0]!.evidence.map((entry) => entry.eventId)).toContain(
      "approve-A-2",
    );
  });

  it("isolates concurrent branches and separate runs", async () => {
    const events = [
      corpusRun(),
      approvalEvent("A", 1, { branch: "left" }),
      writeEvent("A", 3, { branch: "right" }),
    ];
    expect((await evaluate(events)).decision.status).toBe("violated");
    events[2]!.attributes!.branch = "left";
    expect((await evaluate(events)).decision.status).toBe("satisfied");

    const other = writeEvent("A", 5, { branch: "left" }, "other-write");
    other.runId = "other-run";
    const read = await openTraceText(corpusJsonl([...events, other]));
    const scoped = evaluateTraceContractDecision(
      { read },
      { scope: { runId: "other-run" }, steps: { prerequisite: approvalRule } },
    );
    expect(scoped.decision.status).toBe("insufficient_evidence");
    expect(reasons(scoped.result)).toEqual(["coverage_incomplete"]);
  });

  it("allows a successful retry after a failed prerequisite", async () => {
    const failed = approvalEvent("A", 1, {}, "failed-approval");
    failed.status = "error";
    const events = [corpusRun(), failed, approvalEvent("A", 3), writeEvent("A", 5)];
    expect((await evaluate(events)).decision.status).toBe("satisfied");

    const onlyFailed = await evaluate([corpusRun(), failed, writeEvent("A", 5)]);
    expect(onlyFailed.decision.status).toBe("violated");
    expect(reasons(onlyFailed.result)).toEqual(["prerequisite_failed"]);
  });

  it("checks actions that never finish and prerequisites without completion", async () => {
    const unfinished = writeEvent("A", 5);
    unfinished.status = "running";
    delete unfinished.endedAt;
    unfinished.timestamp = unfinished.startedAt!;
    const allowed = await openTraceText(
      corpusJsonl([corpusRun(), approvalEvent("A", 1), unfinished]),
    );
    const contract = { steps: { prerequisite: approvalRule } };
    const defaultResult = evaluateTraceContractDecision({ read: allowed }, contract);
    expect(reasons(defaultResult.result)).toEqual(["prerequisite_matched"]);
    expect(defaultResult.decision.firstMismatch?.ruleId).toBe("run.status");
    expect(
      evaluateTraceContractDecision(
        { read: allowed },
        { ...contract, run: { requireCompleted: false } },
      ).decision.status,
    ).toBe("satisfied");
    expect(reasons((await evaluate([corpusRun(), unfinished])).result)).toEqual([
      "prerequisite_missing",
    ]);

    const approval = approvalEvent("A", 1);
    approval.status = "running";
    delete approval.endedAt;
    approval.timestamp = approval.startedAt!;
    const partialRead = await openTraceText(
      corpusJsonl([corpusRun("partial"), approval, writeEvent("A", 5)]),
    );
    const partial = evaluateTraceContractDecision(
      { read: partialRead },
      { run: { requireCompleted: false }, steps: { prerequisite: approvalRule } },
    );
    expect(partial.decision.status).toBe("insufficient_evidence");
    expect(reasons(partial.result)).toEqual(["prerequisite_completion_missing"]);
  });

  it("rejects revoked approvals only when revocation precedes the action", async () => {
    const rule: TraceContractPrerequisiteRule = {
      ...approvalRule,
      revocation: {
        kind: "DECISION",
        name: "revoke",
        prerequisitePaths: ["attributes.grantId"],
        paths: ["attributes.grantId"],
      },
    };
    const revoke = corpusEvent("revoke", "DECISION", "revoke", 3, 4, { grantId: "grant-A" });
    const result = await evaluate([corpusRun(), approvalEvent("A", 1), revoke, writeEvent("A", 5)], rule);
    expect(result.decision.status).toBe("violated");
    expect(reasons(result.result)).toEqual(["prerequisite_revoked"]);

    const later = corpusEvent("revoke", "DECISION", "revoke", 7, 8, { grantId: "grant-A" });
    expect(
      (await evaluate([corpusRun(), approvalEvent("A", 1), writeEvent("A", 5), later], rule))
        .decision.status,
    ).toBe("satisfied");
  });

  it.each([
    { amount: 30 },
    { currency: "EUR" },
    { orderId: "B" },
  ])("does not apply an approval to a different operation %#", async (change) => {
    const result = await evaluate([corpusRun(), approvalEvent("A", 1), writeEvent("A", 5, change)]);
    expect(result.decision.status).toBe("violated");
  });

  it("ignores a later conflicting lookup but detects an earlier conflict", async () => {
    const events = retrievalCase("R1");
    events.push(
      corpusEvent("lookup-later", "RETRIEVER", "lookup", 22, 23, {
        turn: 2, documentId: "B9", revision: 1,
      }),
    );
    expect((await evaluate(events, retrievalRule)).decision.status).toBe("satisfied");

    events[events.length - 1] = corpusEvent("lookup-conflict", "RETRIEVER", "lookup", 11.5, 12, {
      turn: 2, documentId: "B9", revision: 1,
    });
    const conflict = await evaluate(events, retrievalRule);
    expect(conflict.decision.status).toBe("insufficient_evidence");
    expect(reasons(conflict.result)).toContain("conflicting_prerequisites");
  });

  it("treats clock ties and incomparable sources as unknown unless order is explicit", async () => {
    const approval = approvalEvent("A", 1);
    const write = writeEvent("A", 2);
    const tie = await evaluate([corpusRun(), approval, write]);
    expect(tie.decision.status).toBe("insufficient_evidence");
    expect(reasons(tie.result)).toEqual(["ordering_unknown"]);

    approval.attributes!.order = { domain: "serial", start: 1, end: 2 };
    write.attributes!.order = { domain: "serial", start: 3, end: 4 };
    expect((await evaluate([corpusRun(), approval, write])).decision.status).toBe("satisfied");

    delete approval.attributes!.order;
    delete write.attributes!.order;
    write.startedAt = corpusTime(3);
    write.source = { type: "adapter", name: "other" };
    expect((await evaluate([corpusRun(), approval, write])).decision.status).toBe(
      "insufficient_evidence",
    );
    const shared = corpusRun();
    (shared.attributes!.coverage as Record<string, unknown>).clock = "shared";
    expect((await evaluate([shared, approval, write])).decision.status).toBe("satisfied");
  });

  it("never treats matching redacted values as equal", async () => {
    const events = retrievalCase("R1");
    events.find((event) => event.eventId === "lookup-2")!.attributes!.documentId = "[REDACTED]";
    events.find((event) => event.eventId === "receiver-2")!.attributes!.documentId = "[REDACTED]";
    const result = await evaluate(events, retrievalRule);
    expect(result.decision.status).toBe("insufficient_evidence");
    expect(reasons(result.result)).toContain("redacted_reference");
  });

  it("preserves a proven violation alongside missing evidence", async () => {
    const hidden = writeEvent("B", 9);
    delete hidden.attributes!.orderId;
    const result = await evaluate([
      corpusRun(),
      hidden,
      writeEvent("A", 11),
      approvalEvent("A", 12),
    ]);
    expect(result.decision.status).toBe("violated");
    expect(reasons(result.result)).toEqual(
      expect.arrayContaining(["action_unbound", "prerequisite_too_late"]),
    );
    expect(result.decision.firstMismatch?.reasonCode).toBe("prerequisite_too_late");
  });

  it("requires the minimum number of actions according to coverage", async () => {
    expect((await evaluate([corpusRun()])).decision.status).toBe("violated");
    expect((await evaluate([corpusRun("partial")])).decision.status).toBe("insufficient_evidence");
    expect(
      (await evaluate([corpusRun()], { ...approvalRule, minimumActions: 0 })).decision.status,
    ).toBe("satisfied");

    const outside = corpusRun();
    outside.attributes!.coverage = {
      status: "complete",
      source: "synthetic-serial-capture",
      window: { start: corpusTime(0), end: corpusTime(2) },
    };
    expect((await evaluate([outside, writeEvent("A", 5)])).decision.status).toBe(
      "insufficient_evidence",
    );
  });

  it("does not prove absence after the reader discards malformed rows", async () => {
    const read = await openTraceText(corpusJsonl(retrievalCase("R2")) + "{broken\n");
    const { decision } = evaluateTraceContractDecision(
      { read },
      { steps: { prerequisite: retrievalRule } },
    );
    expect(decision.status).toBe("insufficient_evidence");
  });

  it("marks conflicting duplicate records as insufficient evidence", async () => {
    const approval = approvalEvent("A", 1);
    const duplicate = structuredClone(approval);
    duplicate.status = "error";
    const result = await evaluate([corpusRun(), approval, duplicate, writeEvent("A", 5)]);
    expect(result.decision.status).toBe("insufficient_evidence");
    expect(reasons(result.result)).toContain("conflicting_records");
  });

  it("rejects a decision associated with a different trace", async () => {
    const first = await evaluate(approvalCase("A1"));
    const otherEvents = approvalCase("A1").map((event) => ({ ...event, runId: "different-run" }));
    const other = await openTraceText(corpusJsonl(otherEvents));
    const contract = { steps: { prerequisite: approvalRule } };
    const decision = decideTraceContract({
      contract,
      result: first.result,
      input: { read: other },
    });
    expect(decision.status).toBe("not_evaluated");
    expect(formatTraceContractDecisionReport(decision)).toContain("binding-status");

    const report = formatTraceContractDecisionReport(first.decision);
    expect(report).toContain("Prerequisites per action");
    expect(report).toContain("prerequisite_matched");
    const escaped = formatTraceContractDecisionReport({
      ...first.decision,
      prerequisiteFindings: [
        { decision: "violated", reasonCode: "<bad>", message: "<script>alert(1)</script>" },
      ],
    });
    expect(escaped).not.toContain("<script>");
    expect(escaped).toContain("&lt;script&gt;");
  });

  it("clones and validates the opt-in declaration", async () => {
    const input = { steps: { prerequisite: structuredClone(approvalRule) } };
    const defined = defineTraceContract(input);
    input.steps.prerequisite.scope.push("attributes.other");
    expect(defined.steps?.prerequisite?.scope).toEqual(["attributes.branch"]);

    const invalid = {
      steps: { prerequisite: { ...approvalRule, reuse: "sometimes" } },
    };
    expect(validateTraceContractDeclaration(invalid).ok).toBe(false);
    expect(() => defineTraceContract(invalid as never)).toThrow(/reuse/);

    const unknown = {
      steps: { prerequisite: { ...approvalRule, reues: "reusable" } },
    };
    expect(validateTraceContractDeclaration(unknown).issues[0]).toMatchObject({
      code: "unknown_key",
      path: "contract.steps.prerequisite.reues",
    });

    const read = await openTraceText(corpusJsonl(approvalCase("A1")));
    expect(evaluateTraceContract({ read }, invalid as never).status).toBe("error");
    expect(
      evaluateTraceContract(
        { read },
        {
          steps: {
            orderRelations: [
              {
                before: { kind: "TOOL", name: "write_order" },
                after: { kind: "TOOL", name: "write_order" },
              },
            ],
          },
        },
      ).findings.every((finding) => finding.prerequisite === undefined),
    ).toBe(true);
  });

  it("produces deterministic results independent of input file order", async () => {
    const events = approvalCase("A4");
    const first = await evaluate(events);
    const reversed = await evaluate([...events].reverse());
    expect(reversed.decision.status).toBe(first.decision.status);
    expect([...reasons(reversed.result)].sort()).toEqual([...reasons(first.result)].sort());
  });
});

describe("prerequisite compatibility and bounds", () => {
  it("reads schema 0.2 and paired legacy 0.1 traces", async () => {
    const old = approvalCase("A1").map((event) => ({ ...event, schemaVersion: "0.2" }));
    const read02 = await openTraceText(old.map((event) => JSON.stringify(event)).join("\n") + "\n");
    expect(
      evaluateTraceContractDecision({ read: read02 }, { steps: { prerequisite: approvalRule } })
        .decision.status,
    ).toBe("satisfied");

    const base = Date.parse(corpusTime(0));
    const at = (second: number) => base + second * 1000;
    const legacy = [
      {
        schemaVersion: "0.1", event: "run_started", timestamp: at(0), startTime: at(0),
        runId: "legacy", name: "legacy",
        metadata: {
          coverage: {
            status: "complete", source: "legacy-capture",
            window: { start: corpusTime(0), end: corpusTime(20) },
          },
        },
      },
      {
        schemaVersion: "0.1", event: "step_started", timestamp: at(1), startTime: at(1),
        runId: "legacy", stepId: "approval", name: "approval", type: "decision",
        metadata: { orderId: "A" },
      },
      {
        schemaVersion: "0.1", event: "step_completed", timestamp: at(2), endTime: at(2),
        runId: "legacy", stepId: "approval", status: "success", durationMs: 1000,
      },
      {
        schemaVersion: "0.1", event: "step_started", timestamp: at(3), startTime: at(3),
        runId: "legacy", stepId: "write", name: "write_order", type: "tool",
        metadata: { orderId: "A" },
      },
      {
        schemaVersion: "0.1", event: "step_completed", timestamp: at(4), endTime: at(4),
        runId: "legacy", stepId: "write", status: "success", durationMs: 1000,
      },
      {
        schemaVersion: "0.1", event: "run_completed", timestamp: at(5), endTime: at(5),
        runId: "legacy", status: "success", durationMs: 5000,
      },
    ];
    const rule: TraceContractPrerequisiteRule = {
      action: { kind: "TOOL", name: "write_order" },
      requires: { kind: "DECISION", name: "approval", status: "ok" },
      scope: [],
      reference: {
        selected: ["attributes.metadata.orderId"],
        received: { paths: ["attributes.metadata.orderId"] },
      },
      reuse: "single-use",
    };
    for (const rows of [legacy, [legacy[0], legacy[2], legacy[1], ...legacy.slice(3)]]) {
      const read = await openTraceText(rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
      const result = evaluateTraceContractDecision({ read }, { steps: { prerequisite: rule } });
      expect(result.result.diagnostics).toEqual([]);
      expect(reasons(result.result)).toEqual(["prerequisite_matched"]);
      expect(result.decision.status).toBe("satisfied");
    }
  });

  it("detects a third conflicting lookup when cache checks disable incremental matching", async () => {
    const events = retrievalCase("R1");
    events.push(
      corpusEvent("lookup-same", "RETRIEVER", "lookup", 11.1, 11.3, {
        turn: 2, documentId: "B2", revision: 1,
      }),
      corpusEvent("lookup-other", "RETRIEVER", "lookup", 11.5, 12, {
        turn: 2, documentId: "B9", revision: 1,
      }),
    );
    const result = await evaluate(events, {
      ...retrievalRule,
      cache: {
        kind: "LOGIC", name: "cache_hit", status: "ok", freshUntil: "attributes.freshUntil",
      },
    });
    expect(result.decision.status).toBe("insufficient_evidence");
    expect(reasons(result.result)).toContain("conflicting_prerequisites");
  });

  it("does not reuse an earlier clock comparison for an action from another source", async () => {
    const events = retrievalCase("R1");
    const second = corpusEvent("answer-3", "LLM", "answer", 22, 24, { turn: 2 });
    second.source = { type: "adapter", name: "independent" };
    events.push(
      second,
      corpusEvent("receiver-3", "LOGIC", "receiver", 22.5, 23, {
        actionId: "answer-3", documentId: "B2", revision: 1,
      }),
    );
    const result = await evaluate(events, retrievalRule);
    expect(result.decision.status).toBe("insufficient_evidence");
    expect(reasons(result.result)).toContain("ordering_unknown");
  });

  it("requires a declared grant identifier", async () => {
    const approval = approvalEvent("A", 1);
    delete approval.attributes!.grantId;
    const result = await evaluate([corpusRun(), approval, writeEvent("A", 3)]);
    expect(result.decision.status).toBe("insufficient_evidence");
  });

  it("rejects receiver evidence recorded for a different turn", async () => {
    const events = retrievalCase("R1");
    events.find((event) => event.eventId === "receiver-2")!.attributes!.turn = 1;
    const result = await evaluate(events, retrievalRule);
    expect(result.decision.status).toBe("insufficient_evidence");
    expect(reasons(result.result)).toContain("receiver_unavailable");
  });

  it("bounds output while preserving a later violation", async () => {
    const events: PersistedInspectEvent[] = [corpusRun()];
    events.push(corpusEvent("lookup", "RETRIEVER", "lookup", 0, 0.1, {
      turn: 1, documentId: "A",
    }));
    for (let i = 0; i < 2005; i++) {
      events.push(corpusEvent(`answer-${i}`, "LLM", "answer", 1 + i / 10, 1 + i / 10, {
        turn: 1, documentId: i === 2004 ? "B" : "A",
      }));
    }
    const findings = evaluatePrerequisites(
      {
        ...retrievalRule,
        reference: {
          selected: ["attributes.documentId"],
          received: { paths: ["attributes.documentId"] },
        },
      },
      { events, readerWarnings: [] },
    );
    expect(findings.length).toBeLessThanOrEqual(2002);
    expect(findings.at(-1)?.prerequisite).toMatchObject({
      decision: "violated",
      reasonCode: "findings_truncated",
    });
  });

  it("matches many repeated reusable candidates within the work limit", () => {
    const events: PersistedInspectEvent[] = [corpusRun()];
    for (let i = 0; i < 1000; i++) {
      events.push(corpusEvent(`lookup-${i}`, "RETRIEVER", "lookup", i / 10, i / 10 + 0.01, {
        turn: 1, documentId: "A",
      }));
    }
    for (let i = 0; i < 1000; i++) {
      events.push(corpusEvent(`answer-${i}`, "LLM", "answer", 200 + i / 10, 200 + i / 10 + 0.01, {
        turn: 1, documentId: "A",
      }));
    }
    const findings = evaluatePrerequisites(
      {
        ...retrievalRule,
        reference: {
          selected: ["attributes.documentId"],
          received: { paths: ["attributes.documentId"] },
        },
      },
      { events, readerWarnings: [] },
    );
    expect(findings).toHaveLength(1000);
    expect(findings.every((finding) => finding.prerequisite?.decision === "satisfied")).toBe(true);
  });
});

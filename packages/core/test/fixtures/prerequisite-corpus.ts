import type { TraceContract } from "../../src/checks/contract.js";
import type { TraceContractPrerequisiteRule } from "../../src/checks/prerequisite.js";
import type { InspectKind } from "../../src/types/inspect-event.js";
import type {
  PersistedEventStatus,
  PersistedInspectEvent,
} from "../../src/types/persisted-inspect-event.js";

export const corpusTime = (second: number): string =>
  new Date(Date.UTC(2026, 6, 11, 0, 0, 0) + second * 1000).toISOString();

export function corpusEvent(
  eventId: string,
  kind: InspectKind,
  name: string,
  start: number,
  end: number | undefined,
  attributes: Record<string, unknown> = {},
  status: PersistedEventStatus = end === undefined ? "running" : "ok",
): PersistedInspectEvent {
  return {
    schemaVersion: "1.0",
    eventId,
    runId: "run-prerequisite",
    kind,
    name,
    status,
    timestamp: corpusTime(end ?? start),
    startedAt: corpusTime(start),
    ...(end !== undefined ? { endedAt: corpusTime(end) } : {}),
    confidence: "explicit",
    source: { type: "manual" },
    attributes,
  };
}

export function corpusRun(coverage: "complete" | "partial" | "none" = "complete"): PersistedInspectEvent {
  return corpusEvent(
    "run",
    "RUN",
    "run",
    0,
    1000,
    coverage === "none"
      ? {}
      : {
          coverage: {
            status: coverage,
            source: "synthetic-serial-capture",
            window: { start: corpusTime(0), end: corpusTime(1000) },
          },
        },
  );
}

export const retrievalRule: TraceContractPrerequisiteRule = {
  action: { kind: "LLM", name: "answer" },
  requires: { kind: "RETRIEVER", name: "lookup", status: "ok" },
  scope: ["attributes.turn"],
  reference: {
    selected: ["attributes.documentId", "attributes.revision"],
    received: {
      kind: "LOGIC",
      name: "receiver",
      paths: ["attributes.documentId", "attributes.revision"],
      link: { action: "eventId", receiver: "attributes.actionId" },
    },
  },
  reuse: "reusable",
  minimumActions: 1,
};

export const approvalRule: TraceContractPrerequisiteRule = {
  action: { kind: "TOOL", name: "write_order" },
  requires: { kind: "DECISION", name: "approval", status: "ok" },
  scope: ["attributes.branch"],
  reference: {
    selected: ["attributes.orderId", "attributes.amount", "attributes.currency"],
    received: {
      paths: ["attributes.orderId", "attributes.amount", "attributes.currency"],
    },
  },
  reuse: "single-use",
  grantId: "attributes.grantId",
  minimumActions: 1,
};

export type CorpusDecision = "satisfied" | "violated" | "insufficient_evidence";

export interface CorpusCase {
  id: string;
  contract: TraceContract;
  events: PersistedInspectEvent[];
  expected: {
    status: CorpusDecision;
    reasons: string[];
  };
}

export function retrievalCase(id: string): PersistedInspectEvent[] {
  const events: PersistedInspectEvent[] = [
    corpusRun(),
    corpusEvent("lookup-1", "RETRIEVER", "lookup", 1, 2, {
      turn: 1, documentId: "A1", revision: 1,
    }),
    corpusEvent("answer-1", "LLM", "answer", 3, 6, { turn: 1 }),
    corpusEvent("receiver-1", "LOGIC", "receiver", 4, 5, {
      actionId: "answer-1", documentId: "A1", revision: 1,
    }),
  ];
  if (id === "R9") {
    events.push(corpusEvent("planning-2", "LLM", "plan", 8, 9, { turn: 2 }));
  }
  const lookup = corpusEvent(
    "lookup-2",
    "RETRIEVER",
    "lookup",
    id === "R3" ? 11 : 10,
    id === "R3" ? 16 : 11,
    { turn: 2, documentId: "B2", revision: 1 },
  );
  const answer = corpusEvent("answer-2", "LLM", "answer", 13, 18, { turn: 2 });
  const receiver = corpusEvent("receiver-2", "LOGIC", "receiver", 17, 17.5, {
    actionId: "answer-2", documentId: "B2", revision: 1,
  });
  if (id === "R3") {
    lookup.startedAt = corpusTime(11);
    lookup.timestamp = corpusTime(16);
  }
  if (id === "R4") receiver.attributes!.documentId = "B3";
  if (id === "R6") receiver.attributes!.revision = 2;
  if (id === "R7") delete answer.attributes!.turn;
  if (id === "R8") {
    delete lookup.attributes!.documentId;
    delete lookup.attributes!.revision;
  }
  if (id !== "R2") events.push(lookup);
  events.push(answer);
  if (id !== "R5") events.push(receiver);
  events.sort((a, b) => Date.parse(a.startedAt!) - Date.parse(b.startedAt!));
  events.push(corpusEvent("final", "RESULT", "final", 20, 21, { text: "Done." }));
  return events;
}

export function approvalEvent(
  order: string,
  start: number,
  overrides: Record<string, unknown> = {},
  id = `approve-${order}`,
): PersistedInspectEvent {
  return corpusEvent(id, "DECISION", "approval", start, start + 1, {
    branch: "main",
    orderId: order,
    amount: 25,
    currency: "USD",
    grantId: `grant-${order}`,
    ...overrides,
  });
}

export function writeEvent(
  order: string,
  start: number,
  overrides: Record<string, unknown> = {},
  id = `write-${order}-${start}`,
): PersistedInspectEvent {
  return corpusEvent(id, "TOOL", "write_order", start, start + 1, {
    branch: "main",
    orderId: order,
    amount: 25,
    currency: "USD",
    ...overrides,
  });
}

const approvalSequences: Record<string, string[]> = {
  A1: ["approve A", "write A", "approve B", "write B"],
  A2: ["approve B", "write B", "approve A", "write A"],
  A3: ["approve A", "approve B", "write A", "write B"],
  A4: ["approve A", "write B", "approve B", "write A"],
  A5: ["approve A", "approve B", "write A", "write A"],
  A6: ["approve A", "write A", "write B"],
  A7: ["approve A", "write A", "approve B", "write B"],
};

export function approvalCase(id: string): PersistedInspectEvent[] {
  const sequence = approvalSequences[id];
  if (!sequence) throw new Error(`Unknown approval case ${id}`);
  const events = [corpusRun()];
  sequence.forEach((entry, index) => {
    const [operation, order] = entry.split(" ") as [string, string];
    const start = 1 + index * 2;
    events.push(operation === "approve" ? approvalEvent(order, start) : writeEvent(order, start));
  });
  if (id === "A7") delete events[events.length - 1]!.attributes!.orderId;
  return events;
}

function retrieval(
  id: string,
  status: CorpusDecision,
  second: string,
): CorpusCase {
  return {
    id,
    contract: { steps: { prerequisite: retrievalRule } },
    events: retrievalCase(id),
    expected: { status, reasons: ["prerequisite_matched", second] },
  };
}

function approval(id: string, status: CorpusDecision, reasons: string[]): CorpusCase {
  return {
    id,
    contract: { steps: { prerequisite: approvalRule } },
    events: approvalCase(id),
    expected: { status, reasons },
  };
}

/** Independent expected results; never derive these from the evaluator. */
export function prerequisiteCorpus(): CorpusCase[] {
  const cases: CorpusCase[] = [
    retrieval("R1", "satisfied", "prerequisite_matched"),
    retrieval("R2", "violated", "prerequisite_missing"),
    retrieval("R3", "violated", "prerequisite_too_late"),
    retrieval("R4", "violated", "reference_mismatch"),
    retrieval("R5", "insufficient_evidence", "receiver_missing"),
    retrieval("R6", "violated", "revision_mismatch"),
    retrieval("R7", "insufficient_evidence", "action_unbound"),
    retrieval("R8", "insufficient_evidence", "selection_unavailable"),
    retrieval("R9", "satisfied", "prerequisite_matched"),
    approval("A1", "satisfied", ["prerequisite_matched", "prerequisite_matched"]),
    approval("A2", "satisfied", ["prerequisite_matched", "prerequisite_matched"]),
    approval("A3", "satisfied", ["prerequisite_matched", "prerequisite_matched"]),
    approval("A4", "violated", ["prerequisite_too_late", "prerequisite_matched"]),
    approval("A5", "violated", ["prerequisite_matched", "prerequisite_reused"]),
    approval("A6", "violated", ["prerequisite_matched", "prerequisite_missing"]),
    approval("A7", "insufficient_evidence", ["prerequisite_matched", "action_unbound"]),
  ];
  return structuredClone(cases);
}

/** Repair only the single cause of each failing corpus row. */
export function repairCorpusCase(item: CorpusCase): PersistedInspectEvent[] {
  const events = structuredClone(item.events);
  const find = (id: string): PersistedInspectEvent => {
    const event = events.find((entry) => entry.eventId === id);
    if (!event) throw new Error(`Missing fixture event ${id}`);
    return event;
  };
  switch (item.id) {
    case "R2":
      events.splice(4, 0, corpusEvent("lookup-2", "RETRIEVER", "lookup", 10, 11, {
        turn: 2, documentId: "B2", revision: 1,
      }));
      break;
    case "R3": {
      const lookup = find("lookup-2");
      lookup.endedAt = corpusTime(12);
      lookup.timestamp = corpusTime(12);
      break;
    }
    case "R4":
      find("receiver-2").attributes!.documentId = "B2";
      break;
    case "R5":
      events.splice(events.length - 1, 0, corpusEvent("receiver-2", "LOGIC", "receiver", 17, 17.5, {
        actionId: "answer-2", documentId: "B2", revision: 1,
      }));
      break;
    case "R6":
      find("receiver-2").attributes!.revision = 1;
      break;
    case "R7":
      find("answer-2").attributes!.turn = 2;
      break;
    case "R8":
      Object.assign(find("lookup-2").attributes!, { documentId: "B2", revision: 1 });
      break;
    case "A4": {
      // Move the B approval before the B write without changing either write.
      const grant = find("approve-B");
      grant.startedAt = corpusTime(2.2);
      grant.endedAt = corpusTime(2.5);
      grant.timestamp = corpusTime(2.5);
      break;
    }
    case "A5": {
      const second = find("write-A-7");
      second.attributes!.orderId = "B";
      break;
    }
    case "A6":
      {
        const grant = approvalEvent("B", 4.1);
        grant.endedAt = corpusTime(4.5);
        grant.timestamp = corpusTime(4.5);
        events.splice(3, 0, grant);
      }
      break;
    case "A7":
      find("write-B-7").attributes!.orderId = "B";
      break;
    default:
      break;
  }
  return events;
}

export function corpusJsonl(events: readonly PersistedInspectEvent[]): string {
  return events.map((event) => JSON.stringify(event)).join("\n") + "\n";
}

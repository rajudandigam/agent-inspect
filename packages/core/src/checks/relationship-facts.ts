/**
 * Read-time typed relationship facts (6.22).
 *
 * Facts never rewrite parent hierarchy. Confidence is explicit or correlated only —
 * never inferred from timestamps alone.
 *
 * @experimental Available through `agent-inspect/checks`.
 */

import type { PersistedInspectEvent } from "../types/persisted-inspect-event.js";
import { extractSessionWorkflowMetadata } from "../sessions/metadata.js";

export type TraceRelationshipType =
  | "parent-child"
  | "source-lineage"
  | "attempt-of"
  | "retry-of"
  | "fallback-of"
  | "remediation-of"
  | "evidence-for"
  | "accepted-by"
  | "supersedes";

export type TraceRelationshipConfidence = "explicit" | "correlated" | "unknown";

/**
 * Bounded relationship edge derived at read time.
 *
 * @experimental
 */
export interface TraceRelationship {
  type: TraceRelationshipType;
  fromEventId: string;
  toEventId?: string;
  externalRef?: string;
  confidence: TraceRelationshipConfidence;
  basis: readonly string[];
}

export interface TraceRelationshipDiagnostic {
  code: string;
  message: string;
  eventId?: string;
}

function attrs(event: PersistedInspectEvent): Record<string, unknown> {
  return event.attributes && typeof event.attributes === "object"
    ? event.attributes
    : {};
}

function stringAttr(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function nestedMetadataBag(
  bag: Record<string, unknown>,
): Record<string, unknown> | undefined {
  return bag.metadata && typeof bag.metadata === "object" && !Array.isArray(bag.metadata)
    ? (bag.metadata as Record<string, unknown>)
    : undefined;
}

function positiveAttempt(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) {
    return undefined;
  }
  if (!Number.isInteger(value)) {
    return undefined;
  }
  return value;
}

interface ResolvedIdentityField {
  value: string;
  basis: string;
}

interface ResolvedAttemptField {
  value: number;
  basis: string;
}

function resolveAttemptIdentity(
  bag: Record<string, unknown>,
  nested: Record<string, unknown> | undefined,
): {
  identity?: ResolvedIdentityField;
  attempt?: ResolvedAttemptField;
  identityConflict: boolean;
  attemptConflict: boolean;
} {
  const identityCandidates: ResolvedIdentityField[] = [];
  const pushIdentity = (
    record: Record<string, unknown> | undefined,
    key: "attemptOf" | "operationId",
    prefix: string,
  ): void => {
    if (!record) return;
    const value = stringAttr(record, key);
    if (value !== undefined) {
      identityCandidates.push({ value, basis: `${prefix}${key}` });
    }
  };
  pushIdentity(bag, "attemptOf", "attributes.");
  pushIdentity(bag, "operationId", "attributes.");
  pushIdentity(nested, "attemptOf", "attributes.metadata.");
  pushIdentity(nested, "operationId", "attributes.metadata.");

  const attemptCandidates: ResolvedAttemptField[] = [];
  const pushAttempt = (
    record: Record<string, unknown> | undefined,
    key: "attempt" | "attemptNumber",
    prefix: string,
  ): void => {
    if (!record) return;
    const value = positiveAttempt(record[key]);
    if (value !== undefined) {
      attemptCandidates.push({ value, basis: `${prefix}${key}` });
    }
  };
  pushAttempt(bag, "attempt", "attributes.");
  pushAttempt(bag, "attemptNumber", "attributes.");
  pushAttempt(nested, "attempt", "attributes.metadata.");
  pushAttempt(nested, "attemptNumber", "attributes.metadata.");

  const identity = identityCandidates[0];
  const attempt = attemptCandidates[0];
  const identityConflict = identityCandidates.some(
    (candidate) => identity !== undefined && candidate.value !== identity.value,
  );
  const attemptConflict = attemptCandidates.some(
    (candidate) => attempt !== undefined && candidate.value !== attempt.value,
  );
  return {
    ...(identity !== undefined ? { identity } : {}),
    ...(attempt !== undefined ? { attempt } : {}),
    identityConflict,
    attemptConflict,
  };
}

/**
 * Derive typed relationship facts from persisted events without mutating hierarchy.
 */
export function deriveRelationshipFacts(
  events: readonly PersistedInspectEvent[],
): {
  relationships: readonly TraceRelationship[];
  diagnostics: readonly TraceRelationshipDiagnostic[];
} {
  const relationships: TraceRelationship[] = [];
  const diagnostics: TraceRelationshipDiagnostic[] = [];
  const byId = new Map(events.map((event) => [event.eventId, event]));
  const seen = new Set<string>();

  const push = (edge: TraceRelationship): void => {
    const key = `${edge.type}:${edge.fromEventId}:${edge.toEventId ?? ""}:${edge.externalRef ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    relationships.push(edge);
  };

  for (const event of events) {
    if (event.parentId) {
      push({
        type: "parent-child",
        fromEventId: event.parentId,
        toEventId: event.eventId,
        confidence: byId.has(event.parentId) ? "explicit" : "unknown",
        basis: ["persisted.parentId"],
      });
      if (!byId.has(event.parentId)) {
        diagnostics.push({
          code: "AI_RELATIONSHIP_PARENT_MISSING",
          message: `parentId ${event.parentId} is not present in the event set.`,
          eventId: event.eventId,
        });
      }
    }

    const bag = attrs(event);
    const nestedBag = nestedMetadataBag(bag);
    const meta = extractSessionWorkflowMetadata(bag) ?? {};
    const nested = nestedBag ? extractSessionWorkflowMetadata(nestedBag) : undefined;
    const workflow = { ...nested, ...meta };

    if (workflow.retryOf) {
      const target = events.find((candidate) => candidate.runId === workflow.retryOf);
      push({
        type: "retry-of",
        fromEventId: event.eventId,
        ...(target ? { toEventId: target.eventId } : {}),
        externalRef: workflow.retryOf,
        confidence: target ? "explicit" : "correlated",
        basis: ["attributes.retryOf"],
      });
    }

    const resolvedAttempt = resolveAttemptIdentity(bag, nestedBag);
    if (resolvedAttempt.identityConflict || resolvedAttempt.attemptConflict) {
      diagnostics.push({
        code: "AI_RELATIONSHIP_IDENTITY_CONFLICT",
        message: `Event ${event.eventId} has conflicting attempt identity fields.`,
        eventId: event.eventId,
      });
    }
    if (
      resolvedAttempt.identity !== undefined &&
      resolvedAttempt.attempt !== undefined &&
      !resolvedAttempt.attemptConflict
    ) {
      push({
        type: "attempt-of",
        fromEventId: event.eventId,
        externalRef: resolvedAttempt.identity.value,
        confidence: "explicit",
        basis: [resolvedAttempt.attempt.basis, resolvedAttempt.identity.basis],
      });
    }

    const fallbackOf = stringAttr(bag, "fallbackOf");
    if (fallbackOf) {
      push({
        type: "fallback-of",
        fromEventId: event.eventId,
        externalRef: fallbackOf,
        confidence: "explicit",
        basis: ["attributes.fallbackOf"],
      });
    }

    const remediationOf = stringAttr(bag, "remediationOf");
    if (remediationOf) {
      push({
        type: "remediation-of",
        fromEventId: event.eventId,
        externalRef: remediationOf,
        confidence: "explicit",
        basis: ["attributes.remediationOf"],
      });
    }

    const evidenceFor = stringAttr(bag, "evidenceFor");
    if (evidenceFor) {
      push({
        type: "evidence-for",
        fromEventId: event.eventId,
        ...(byId.has(evidenceFor) ? { toEventId: evidenceFor } : { externalRef: evidenceFor }),
        confidence: byId.has(evidenceFor) ? "explicit" : "correlated",
        basis: ["attributes.evidenceFor"],
      });
    }

    const acceptedBy = stringAttr(bag, "acceptedBy");
    if (acceptedBy) {
      push({
        type: "accepted-by",
        fromEventId: event.eventId,
        ...(byId.has(acceptedBy) ? { toEventId: acceptedBy } : { externalRef: acceptedBy }),
        confidence: byId.has(acceptedBy) ? "explicit" : "correlated",
        basis: ["attributes.acceptedBy"],
      });
    }

    const supersedes = stringAttr(bag, "supersedes");
    if (supersedes) {
      push({
        type: "supersedes",
        fromEventId: event.eventId,
        ...(byId.has(supersedes) ? { toEventId: supersedes } : { externalRef: supersedes }),
        confidence: byId.has(supersedes) ? "explicit" : "correlated",
        basis: ["attributes.supersedes"],
      });
    }

    const sourceLineage = stringAttr(bag, "sourceLineage") ?? stringAttr(bag, "sourceEventId");
    if (sourceLineage) {
      push({
        type: "source-lineage",
        fromEventId: event.eventId,
        externalRef: sourceLineage,
        confidence: "explicit",
        basis: ["attributes.sourceLineage"],
      });
    }

    const unsupported = stringAttr(bag, "relationshipType");
    if (
      unsupported &&
      unsupported !== "parent-child" &&
      ![
        "source-lineage",
        "attempt-of",
        "retry-of",
        "fallback-of",
        "remediation-of",
        "evidence-for",
        "accepted-by",
        "supersedes",
      ].includes(unsupported)
    ) {
      diagnostics.push({
        code: "AI_RELATIONSHIP_UNSUPPORTED_TYPE",
        message: `Unsupported relationshipType ${unsupported} was reported without flattening.`,
        eventId: event.eventId,
      });
    }
  }

  return {
    relationships: Object.freeze(relationships),
    diagnostics: Object.freeze(diagnostics),
  };
}

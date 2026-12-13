/**
 * Helpers for CI Evidence v2 packages (same files as share-safe bundles).
 */
import { parseTraceJsonl } from "../read-trace.js";
import { traceEventsToPersistedInspectEvents } from "../persisted/from-trace-event.js";
import type { PersistedInspectEvent } from "../types/persisted-inspect-event.js";
import { buildEvidenceHtmlShell } from "./html-shell.js";
import {
  buildEvidenceManifest,
  collectTraceSchemaVersions,
  serializeEvidenceManifest,
} from "./manifest.js";
import { sha256Hex } from "./hash.js";
import {
  EVIDENCE_ASSESSMENT_NOTE,
  EVIDENCE_FORMAT_VERSION,
  EVIDENCE_MANIFEST_FILENAME,
  EVIDENCE_RESOLVED_CONTRACT_FILENAME,
  type EvidenceContractBinding,
  type EvidenceManifest,
  type EvidenceSafeStatus,
} from "./types.js";
import { EVIDENCE_HTML_FILENAME } from "./html-shell.js";
import {
  bindCheckResultsToContract,
  buildEvidenceContractPackage,
  serializeCheckResultsJson,
  type BuildEvidenceContractPackageInput,
} from "./contract-binding.js";
import {
  buildEvidenceContractsViewHtml,
  buildEvidenceOutcomesViewHtml,
  type EvidenceCheckFindingSummary,
} from "./views-contract.js";

export interface EvidenceCiPackageInput {
  generatorVersion: string;
  runIds: readonly string[];
  /** Pre-redaction source bytes keyed by run id (for sourceHashes). */
  sourceContents: ReadonlyMap<string, string> | Record<string, string>;
  /** Redacted combined JSONL written as trace.jsonl. */
  redactedTraceJsonl: string;
  redactionProfile: "local" | "share" | "strict";
  assessmentStatus: EvidenceSafeStatus;
  sourceStatus?: EvidenceSafeStatus;
  checkResultsJson: string;
  createdAt?: string;
  summaryText?: string;
  /** Optional TraceFacts/parity summary embedded in evidence.json (6.14+). */
  semantics?: EvidenceManifest["semantics"];
  /**
   * Optional TraceContract / preset binding (6.28+).
   * When omitted, no contract section is written (older Evidence shape).
   * Pass `{ engineVersion, source }` with neither contract nor preset to record `unavailable`.
   */
  contractPackage?: BuildEvidenceContractPackageInput;
}

export interface EvidenceCiPackageFiles {
  "evidence.html": string;
  "evidence.json": string;
  "check-results.json": string;
  "trace.jsonl": string;
  "contract.resolved.json"?: string;
  manifest: EvidenceManifest;
}

function asMap(
  value: ReadonlyMap<string, string> | Record<string, string>,
): Map<string, string> {
  if (value instanceof Map) return new Map(value);
  return new Map(Object.entries(value));
}

function asFiniteCount(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
  }
  return undefined;
}

function asStatusString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function boundFindingMessage(message: string, max = 200): string {
  const trimmed = message.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

/**
 * Parse final check-results.json for HTML summary.
 * Artifact assessment stays separate; never invent gate zeros when findings exist.
 */
export function parseCheckResultsForEvidenceHtml(
  checkResultsJson: string,
  runIds: readonly string[],
  assessmentStatus: EvidenceSafeStatus,
  sourceStatus?: EvidenceSafeStatus,
): {
  checkStatus?: string;
  runs: Array<{
    runId: string;
    status: EvidenceSafeStatus;
    checkStatus?: string;
    sourceStatus?: EvidenceSafeStatus;
    errors: number;
    warnings: number;
    findings: number;
  }>;
  findingSummaries: EvidenceCheckFindingSummary[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(checkResultsJson) as unknown;
  } catch {
    return {
      runs: runIds.map((runId) => ({
        runId,
        status: assessmentStatus,
        ...(sourceStatus !== undefined ? { sourceStatus } : {}),
        errors: 0,
        warnings: 0,
        findings: 0,
      })),
      findingSummaries: [],
    };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      runs: runIds.map((runId) => ({
        runId,
        status: assessmentStatus,
        ...(sourceStatus !== undefined ? { sourceStatus } : {}),
        errors: 0,
        warnings: 0,
        findings: 0,
      })),
      findingSummaries: [],
    };
  }

  const root = parsed as Record<string, unknown>;
  const rootCheckStatus = asStatusString(root.checkStatus);
  const findingsRaw = Array.isArray(root.findings) ? root.findings : [];
  const findingsByRun = new Map<string, number>();
  const findingSummaries: EvidenceCheckFindingSummary[] = [];

  for (const item of findingsRaw) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    const finding = item as Record<string, unknown>;
    const runId =
      asStatusString(finding.runId) ??
      (finding.evidence !== undefined &&
      Array.isArray(finding.evidence) &&
      finding.evidence[0] !== null &&
      typeof finding.evidence[0] === "object" &&
      !Array.isArray(finding.evidence[0])
        ? asStatusString((finding.evidence[0] as Record<string, unknown>).runId)
        : undefined);
    if (runId !== undefined) {
      findingsByRun.set(runId, (findingsByRun.get(runId) ?? 0) + 1);
    }
    const ruleId = asStatusString(finding.ruleId) ?? "unknown";
    const severity = asStatusString(finding.severity) ?? "error";
    const message =
      typeof finding.message === "string" ? boundFindingMessage(finding.message) : "Finding recorded";
    findingSummaries.push({
      ...(runId !== undefined ? { runId } : { runId: runIds[0] ?? "unknown" }),
      ruleId,
      severity,
      message,
      ...(asStatusString(finding.category) !== undefined
        ? { category: asStatusString(finding.category) }
        : {}),
      ...(asStatusString(finding.detector) !== undefined
        ? { detector: asStatusString(finding.detector) }
        : {}),
    });
  }

  const runsRaw = Array.isArray(root.runs) ? root.runs : [];
  const runMap = new Map<
    string,
    {
      checkStatus?: string;
      errors: number;
      warnings: number;
      findings: number;
    }
  >();

  for (const item of runsRaw) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    const run = item as Record<string, unknown>;
    const runId = asStatusString(run.runId);
    if (runId === undefined) continue;
    const findingsCount =
      asFiniteCount(run.findings) ?? findingsByRun.get(runId) ?? 0;
    runMap.set(runId, {
      ...(asStatusString(run.checkStatus) !== undefined
        ? { checkStatus: asStatusString(run.checkStatus) }
        : rootCheckStatus !== undefined
          ? { checkStatus: rootCheckStatus }
          : {}),
      errors: asFiniteCount(run.errors) ?? 0,
      warnings: asFiniteCount(run.warnings) ?? 0,
      findings: findingsCount,
    });
  }

  const runs = runIds.map((runId) => {
    const matched = runMap.get(runId);
    if (matched !== undefined) {
      return {
        runId,
        status: assessmentStatus,
        ...(matched.checkStatus !== undefined ? { checkStatus: matched.checkStatus } : {}),
        ...(sourceStatus !== undefined ? { sourceStatus } : {}),
        errors: matched.errors,
        warnings: matched.warnings,
        findings: matched.findings,
      };
    }
    return {
      runId,
      status: assessmentStatus,
      ...(rootCheckStatus !== undefined ? { checkStatus: rootCheckStatus } : {}),
      ...(sourceStatus !== undefined ? { sourceStatus } : {}),
      errors: 0,
      warnings: 0,
      findings: findingsByRun.get(runId) ?? 0,
    };
  });

  return {
    ...(rootCheckStatus !== undefined ? { checkStatus: rootCheckStatus } : {}),
    runs,
    findingSummaries,
  };
}

/**
 * Build per-run persisted events from the redacted artifact only (already bounded).
 */
export function persistedEventsByRunFromRedactedJsonl(
  redactedTraceJsonl: string,
  runIds: readonly string[],
): Array<{ runId: string; events: PersistedInspectEvent[] }> {
  let persisted: PersistedInspectEvent[] = [];
  try {
    const parsed = parseTraceJsonl(redactedTraceJsonl, { warnings: false });
    persisted = [...parsed.persisted];
    if (persisted.length === 0 && parsed.events.length > 0) {
      persisted = traceEventsToPersistedInspectEvents(parsed.events);
    }
  } catch {
    persisted = [];
  }

  return runIds.map((runId) => ({
    runId,
    events: persisted.filter((event) => event.runId === runId),
  }));
}

/**
 * Build the standard CI evidence files (in memory) using Evidence v2 helpers.
 * Order (6.29.3): resolve → safety → bind → HTML → manifest last.
 * Optionally packages `contract.resolved.json` and binds digests (6.28+).
 */
export function buildEvidenceCiPackage(input: EvidenceCiPackageInput): EvidenceCiPackageFiles {
  const sources = asMap(input.sourceContents);
  const sourceHashes = input.runIds.map((runId) => ({
    runId,
    algorithm: "sha256" as const,
    hash: sha256Hex(sources.get(runId) ?? ""),
  }));
  const schemaVersions = new Set<string>();
  for (const content of sources.values()) {
    for (const version of collectTraceSchemaVersions(content)) {
      schemaVersions.add(version);
    }
  }
  for (const version of collectTraceSchemaVersions(input.redactedTraceJsonl)) {
    schemaVersions.add(version);
  }

  const createdAt = input.createdAt ?? new Date().toISOString();

  let checkResultsJson = input.checkResultsJson;
  let contractBinding: EvidenceContractBinding | undefined;
  let contractFileContent: string | undefined;

  if (input.contractPackage !== undefined) {
    const packaged = buildEvidenceContractPackage({
      ...input.contractPackage,
      engineVersion: input.contractPackage.engineVersion || input.generatorVersion,
    });
    contractBinding = packaged.binding;
    if (packaged.resolvedJson !== undefined) {
      contractFileContent = packaged.resolvedJson;
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(checkResultsJson) as Record<string, unknown>;
    } catch {
      parsed = { raw: checkResultsJson };
    }
    checkResultsJson = serializeCheckResultsJson(
      bindCheckResultsToContract(parsed, packaged.checkBinding),
    );
  }

  const checkParsed = parseCheckResultsForEvidenceHtml(
    checkResultsJson,
    input.runIds,
    input.assessmentStatus,
    input.sourceStatus,
  );
  const eventsByRun = persistedEventsByRunFromRedactedJsonl(
    input.redactedTraceJsonl,
    input.runIds,
  );

  const evidenceHtml = buildEvidenceHtmlShell({
    title: "AgentInspect evidence",
    runIds: input.runIds,
    assessmentStatus: input.assessmentStatus,
    sourceStatus: input.sourceStatus,
    redactionProfile: input.redactionProfile,
    verificationPolicy: input.redactionProfile,
    generatorName: "agent-inspect",
    generatorVersion: input.generatorVersion,
    createdAt,
    summaryText: input.summaryText,
    checkSummary: {
      // Artifact assessment for the packaged files — not check pass/fail.
      aggregateStatus: input.assessmentStatus,
      ...(checkParsed.checkStatus !== undefined
        ? { checkStatus: checkParsed.checkStatus }
        : {}),
      runs: checkParsed.runs,
    },
    viewBodies: {
      outcomes: buildEvidenceOutcomesViewHtml(eventsByRun),
      contracts: buildEvidenceContractsViewHtml({
        aggregateStatus: input.assessmentStatus,
        runs: checkParsed.runs,
        findingSummaries: checkParsed.findingSummaries,
        ...(checkParsed.checkStatus !== undefined
          ? { checkStatus: checkParsed.checkStatus }
          : {}),
      }),
    },
    ...(contractBinding !== undefined
      ? {
          contractBinding: {
            status: contractBinding.status,
            ...(contractBinding.sha256 !== undefined
              ? { sha256: contractBinding.sha256 }
              : {}),
            ...(contractBinding.note !== undefined ? { note: contractBinding.note } : {}),
            ruleCount: contractBinding.ruleIds.length,
          },
        }
      : {}),
  });

  const packaged = [
    { path: EVIDENCE_HTML_FILENAME, content: evidenceHtml },
    { path: "check-results.json", content: checkResultsJson },
    { path: "trace.jsonl", content: input.redactedTraceJsonl },
    ...(contractFileContent !== undefined
      ? [{ path: EVIDENCE_RESOLVED_CONTRACT_FILENAME, content: contractFileContent }]
      : []),
  ];

  const manifest = buildEvidenceManifest({
    generatorVersion: input.generatorVersion,
    runIds: input.runIds,
    traceSchemaVersions: [...schemaVersions].sort((a, b) => a.localeCompare(b)),
    sourceHashes,
    redactionProfile: input.redactionProfile,
    verificationPolicy: input.redactionProfile,
    assessmentStatus: input.assessmentStatus,
    sourceStatus: input.sourceStatus,
    files: packaged,
    createdAt,
    note: EVIDENCE_ASSESSMENT_NOTE,
    ...(input.semantics !== undefined ? { semantics: input.semantics } : {}),
    ...(contractBinding !== undefined ? { contract: contractBinding } : {}),
  });

  return {
    "evidence.html": evidenceHtml,
    "evidence.json": serializeEvidenceManifest(manifest),
    "check-results.json": checkResultsJson,
    "trace.jsonl": input.redactedTraceJsonl,
    ...(contractFileContent !== undefined
      ? { [EVIDENCE_RESOLVED_CONTRACT_FILENAME]: contractFileContent }
      : {}),
    manifest,
  };
}

export { EVIDENCE_FORMAT_VERSION, EVIDENCE_HTML_FILENAME, EVIDENCE_MANIFEST_FILENAME };

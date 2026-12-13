import { describe, expect, it } from "vitest";

import {
  buildEvidenceCiPackage,
  verifyEvidenceDirectory,
} from "../../src/evidence/index.js";
import { parseCheckResultsForEvidenceHtml } from "../../src/evidence/ci.js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const CANARY = "CANARY_SECRET_should_never_appear_in_html_zz9";

function outcomeLine(
  runId: string,
  eventId: string,
  name: string,
  status: "passed" | "failed" | "unknown" | "skipped",
): string {
  return JSON.stringify({
    schemaVersion: "1.0",
    eventId,
    runId,
    kind: "OUTCOME",
    name,
    status: status === "passed" ? "ok" : status === "failed" ? "error" : "unknown",
    timestamp: "2026-12-13T00:00:00.000Z",
    confidence: "explicit",
    source: { type: "manual" },
    attributes: {
      outcomeStatus: status,
      outcomeExpectation: name,
    },
  });
}

describe("evidence CI package (6.10-8)", () => {
  it("builds a verifiable evidence package for CI failure artifacts", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "ai-evidence-ci-"));
    try {
      const source = '{"schemaVersion":"0.2","runId":"run_ci","kind":"RUN","name":"ci"}\n';
      const redacted = source;
      const pkg = buildEvidenceCiPackage({
        generatorVersion: "6.10.0",
        runIds: ["run_ci"],
        sourceContents: { run_ci: source },
        redactedTraceJsonl: redacted,
        redactionProfile: "share",
        assessmentStatus: "UNSAFE",
        checkResultsJson: '{"aggregateStatus":"UNSAFE","runs":[]}\n',
        createdAt: "2026-08-02T00:00:00.000Z",
        semantics: {
          projectionVersion: "logical-lifecycle-0.1",
          finishedToolNames: ["lookup_orders"],
          contractStatus: "fail",
        },
      });
      await writeFile(path.join(tmp, "evidence.html"), pkg["evidence.html"], "utf-8");
      await writeFile(path.join(tmp, "evidence.json"), pkg["evidence.json"], "utf-8");
      await writeFile(path.join(tmp, "check-results.json"), pkg["check-results.json"], "utf-8");
      await writeFile(path.join(tmp, "trace.jsonl"), pkg["trace.jsonl"], "utf-8");

      const verified = await verifyEvidenceDirectory(tmp);
      expect(verified.ok).toBe(true);
      expect(pkg.manifest.semantics?.finishedToolNames).toEqual(["lookup_orders"]);
      expect(pkg.manifest.files.map((f) => f.path).sort()).toEqual([
        "check-results.json",
        "evidence.html",
        "trace.jsonl",
      ]);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("shows SAFE artifact with failed check, real findings, and named outcomes", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "ai-evidence-ci-outcomes-"));
    try {
      const runId = "run_fail";
      const redacted = [
        outcomeLine(runId, "out_fail", "deadline.met", "failed"),
        outcomeLine(runId, "out_unk", "schema.valid", "unknown"),
        outcomeLine(runId, "out_skip", "optional.probe", "skipped"),
      ].join("\n");
      const checkResults = {
        aggregateStatus: "SAFE",
        checkStatus: "fail",
        runs: [
          {
            runId,
            checkStatus: "fail",
            errors: 0,
            warnings: 0,
            findings: 1,
            rulesEvaluated: 3,
          },
        ],
        findings: [
          {
            ruleId: "outcome.status",
            severity: "error",
            status: "fail",
            message: "Observed failed outcome deadline.met",
            expected: { failOn: ["failed"], secret: CANARY },
            actual: [{ name: "deadline.met", status: "failed", prompt: CANARY }],
            evidence: [{ runId, eventId: "out_fail", kind: "OUTCOME", path: CANARY }],
          },
        ],
      };

      const pkg = buildEvidenceCiPackage({
        generatorVersion: "6.31.0",
        runIds: [runId],
        sourceContents: { [runId]: redacted },
        redactedTraceJsonl: redacted,
        redactionProfile: "share",
        assessmentStatus: "SAFE",
        checkResultsJson: `${JSON.stringify(checkResults)}\n`,
        createdAt: "2026-12-13T00:00:00.000Z",
      });

      expect(pkg["evidence.html"]).toContain("Artifact status:");
      expect(pkg["evidence.html"]).toContain(">SAFE<");
      expect(pkg["evidence.html"]).toContain("Check status:");
      expect(pkg["evidence.html"]).toContain(">fail<");
      expect(pkg["evidence.html"]).toMatch(/<td>1<\/td>\s*<\/tr>/);
      expect(pkg["evidence.html"]).toContain("deadline.met");
      expect(pkg["evidence.html"]).toContain(">failed<");
      expect(pkg["evidence.html"]).toContain(">unknown<");
      expect(pkg["evidence.html"]).toContain(">skipped<");
      expect(pkg["evidence.html"]).toContain("outcome.status");
      expect(pkg["evidence.html"]).toMatch(
        /id="view-outcomes"[\s\S]*?deadline\.met[\s\S]*?id="view-contracts"/,
      );
      expect(pkg["evidence.html"]).not.toMatch(
        /id="view-outcomes"[\s\S]*?This view will be filled in a later AgentInspect 6\.10 release[\s\S]*?id="view-contracts"/,
      );
      expect(pkg["evidence.html"]).not.toContain(CANARY);

      await writeFile(path.join(tmp, "evidence.html"), pkg["evidence.html"], "utf-8");
      await writeFile(path.join(tmp, "evidence.json"), pkg["evidence.json"], "utf-8");
      await writeFile(path.join(tmp, "check-results.json"), pkg["check-results.json"], "utf-8");
      await writeFile(path.join(tmp, "trace.jsonl"), pkg["trace.jsonl"], "utf-8");
      const verified = await verifyEvidenceDirectory(tmp);
      expect(verified.ok).toBe(true);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("renders pass checks without inventing findings", () => {
    const runId = "run_pass";
    const redacted = outcomeLine(runId, "out_ok", "happy.path", "passed");
    const pkg = buildEvidenceCiPackage({
      generatorVersion: "6.31.0",
      runIds: [runId],
      sourceContents: { [runId]: redacted },
      redactedTraceJsonl: redacted,
      redactionProfile: "share",
      assessmentStatus: "SAFE",
      checkResultsJson: JSON.stringify({
        aggregateStatus: "SAFE",
        checkStatus: "pass",
        runs: [{ runId, checkStatus: "pass", errors: 0, warnings: 0, findings: 0 }],
        findings: [],
      }),
    });
    expect(pkg["evidence.html"]).toContain(">pass<");
    expect(pkg["evidence.html"]).toContain("happy.path");
    expect(pkg["evidence.html"]).toContain(">passed<");
    expect(pkg["evidence.html"]).toMatch(/>0<\/td>\s*<\/tr>/);
  });

  it("keeps missing observation runs empty while observed unknown stays unknown", () => {
    const withUnknown = "run_unknown";
    const missing = "run_missing";
    const redacted = outcomeLine(withUnknown, "out_u", "probe.result", "unknown");
    const pkg = buildEvidenceCiPackage({
      generatorVersion: "6.31.0",
      runIds: [withUnknown, missing],
      sourceContents: {
        [withUnknown]: redacted,
        [missing]: "",
      },
      redactedTraceJsonl: redacted,
      redactionProfile: "share",
      assessmentStatus: "SAFE",
      checkResultsJson: JSON.stringify({
        aggregateStatus: "SAFE",
        checkStatus: "fail",
        runs: [
          { runId: withUnknown, checkStatus: "fail", errors: 0, warnings: 0, findings: 1 },
          { runId: missing, checkStatus: "fail", errors: 0, warnings: 0, findings: 0 },
        ],
        findings: [
          {
            ruleId: "outcome.status",
            severity: "error",
            message: "unknown observation",
            evidence: [{ runId: withUnknown }],
          },
        ],
      }),
    });

    expect(pkg["evidence.html"]).toContain(`<code>${withUnknown}</code>`);
    expect(pkg["evidence.html"]).toContain(`<code>${missing}</code>`);
    expect(pkg["evidence.html"]).toContain("probe.result");
    expect(pkg["evidence.html"]).toContain(">unknown<");
    // Missing run has no observed outcomes block content beyond empty summary.
    expect(pkg["evidence.html"]).toMatch(
      new RegExp(
        `<code>${missing}</code>[\\s\\S]*?No observed outcomes recorded for this run\\.`,
      ),
    );
  });

  it("isolates multi-run finding counts without leakage", () => {
    const left = "run_left";
    const right = "run_right";
    const redacted = [
      outcomeLine(left, "l1", "left.outcome", "failed"),
      outcomeLine(right, "r1", "right.outcome", "passed"),
    ].join("\n");
    const pkg = buildEvidenceCiPackage({
      generatorVersion: "6.31.0",
      runIds: [left, right],
      sourceContents: { [left]: redacted, [right]: redacted },
      redactedTraceJsonl: redacted,
      redactionProfile: "share",
      assessmentStatus: "SAFE",
      checkResultsJson: JSON.stringify({
        aggregateStatus: "SAFE",
        checkStatus: "fail",
        runs: [
          { runId: left, checkStatus: "fail", errors: 0, warnings: 0, findings: 2 },
          { runId: right, checkStatus: "pass", errors: 0, warnings: 0, findings: 0 },
        ],
        findings: [
          {
            ruleId: "a",
            severity: "error",
            message: "left finding one",
            evidence: [{ runId: left }],
          },
          {
            ruleId: "b",
            severity: "error",
            message: "left finding two",
            evidence: [{ runId: left }],
          },
        ],
      }),
    });

    expect(pkg["evidence.html"]).toContain("left.outcome");
    expect(pkg["evidence.html"]).toContain("right.outcome");
    expect(pkg["evidence.html"]).toContain("left finding one");
    expect(pkg["evidence.html"]).toContain("left finding two");
    // Right run row findings stay 0.
    expect(pkg["evidence.html"]).toMatch(
      new RegExp(`<code>${right}</code></td><td class="st-safe">SAFE</td><td class="st-safe">pass</td><td>0</td><td>0</td><td>0</td>`),
    );
  });

  it("treats malformed check-results fields as unavailable without inventing findings", () => {
    const parsed = parseCheckResultsForEvidenceHtml(
      "{not-json",
      ["run_a"],
      "SAFE",
    );
    expect(parsed.checkStatus).toBeUndefined();
    expect(parsed.runs[0]?.findings).toBe(0);
    expect(parsed.findingSummaries).toEqual([]);

    const pkg = buildEvidenceCiPackage({
      generatorVersion: "6.31.0",
      runIds: ["run_a"],
      sourceContents: { run_a: "" },
      redactedTraceJsonl: "",
      redactionProfile: "share",
      assessmentStatus: "SAFE",
      checkResultsJson: "{not-json",
    });
    expect(pkg["evidence.html"]).toContain(">SAFE<");
    expect(pkg["evidence.html"]).toContain(">—<");
  });

  it("escapes hostile run ids and finding messages in HTML", () => {
    const runId = 'run_<script>alert(1)</script>';
    const pkg = buildEvidenceCiPackage({
      generatorVersion: "6.31.0",
      runIds: [runId],
      sourceContents: { [runId]: "" },
      redactedTraceJsonl: "",
      redactionProfile: "share",
      assessmentStatus: "SAFE",
      checkResultsJson: JSON.stringify({
        aggregateStatus: "SAFE",
        checkStatus: "fail",
        runs: [{ runId, checkStatus: "fail", errors: 0, warnings: 0, findings: 1 }],
        findings: [
          {
            ruleId: "xss",
            severity: "error",
            message: '<img src=x onerror=alert(1)>',
            evidence: [{ runId }],
          },
        ],
      }),
    });
    expect(pkg["evidence.html"]).not.toContain("<script>alert(1)</script>");
    expect(pkg["evidence.html"]).toContain("run_&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(pkg["evidence.html"]).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});

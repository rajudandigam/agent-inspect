import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  gateHasThresholds,
  parseGateList,
  renderGateReport,
  resolveTraceDir,
  runGate,
} from "@agent-inspect/core/advanced";

import {
  parseEvidenceFormat,
  parseEvidenceProfile,
  resolveEvidenceOutputDir,
  shouldEmitEvidence,
  writeLocalEvidence,
  type EvidenceOnMode,
} from "./evidence-on.js";
import { loadSessionRuns } from "./sessions-load.js";

export interface GateCommandOptions {
  dir?: string;
  suite?: string;
  maxErrorRate?: string;
  maxP95Duration?: string;
  forbidTool?: string | string[];
  requireObservation?: string | string[];
  json?: boolean;
  format?:
    | "markdown"
    | "json"
    | "json-compact"
    | "html"
    | "junit"
    | "github"
    | "github-annotations";
  output?: string;
  cwd?: string;
  /** Local Evidence v2 emit mode: fail | always | never. */
  evidenceOn?: EvidenceOnMode;
  evidenceDir?: string;
  evidenceProfile?: string;
  evidenceFormat?: string;
}

const SUPPORTED_FORMATS = new Set([
  "markdown",
  "json",
  "json-compact",
  "html",
  "junit",
  "github",
  "github-annotations",
]);

function collectList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.flatMap((item) => parseGateList(item));
}

function parseRate(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid --max-error-rate: ${value}`);
  }
  if (parsed < 0) {
    throw new Error("--max-error-rate must be a non-negative percentage.");
  }
  if (parsed > 100) {
    throw new Error("--max-error-rate must be at most 100.");
  }
  return parsed;
}

function parseDuration(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid --max-p95-duration: ${value}`);
  }
  return parsed;
}

async function writeArtifacts(
  result: Awaited<ReturnType<typeof runGate>>,
  outputDir: string,
): Promise<Record<string, string>> {
  await mkdir(outputDir, { recursive: true });
  const paths = {
    jsonPath: path.join(outputDir, "gate-results.json"),
    markdownPath: path.join(outputDir, "gate-summary.md"),
    htmlPath: path.join(outputDir, "gate-report.html"),
    junitPath: path.join(outputDir, "junit.xml"),
    githubPath: path.join(outputDir, "github-step-summary.md"),
    annotationsPath: path.join(outputDir, "github-annotations.txt"),
  };
  await writeFile(
    paths.jsonPath,
    `${renderGateReport(result, { format: "json" })}\n`,
    "utf-8",
  );
  await writeFile(
    paths.markdownPath,
    `${renderGateReport(result, { format: "markdown" })}\n`,
    "utf-8",
  );
  await writeFile(
    paths.htmlPath,
    `${renderGateReport(result, { format: "html" })}\n`,
    "utf-8",
  );
  await writeFile(
    paths.junitPath,
    `${renderGateReport(result, { format: "junit" })}\n`,
    "utf-8",
  );
  await writeFile(
    paths.githubPath,
    `${renderGateReport(result, { format: "github" })}\n`,
    "utf-8",
  );
  await writeFile(
    paths.annotationsPath,
    `${renderGateReport(result, { format: "github-annotations" })}\n`,
    "utf-8",
  );
  return paths;
}

export async function gateCommand(options: GateCommandOptions = {}): Promise<void> {
  try {
    const format = options.format ?? (options.json ? "json" : "markdown");
    if (!SUPPORTED_FORMATS.has(format)) {
      if (options.json) {
        console.log(
          JSON.stringify({ ok: false, exitCode: 4, error: `Unsupported format: ${format}` }, null, 2),
        );
      } else {
        console.error(`[AgentInspect] Unsupported format: ${format}`);
      }
      process.exitCode = 4;
      return;
    }

    const gateOptions: import("@agent-inspect/core/advanced").RunGateOptions = {
      ...(options.dir !== undefined ? { traceDir: resolveTraceDir({ dir: options.dir }) } : {}),
      ...(options.suite !== undefined ? { suitePath: options.suite } : {}),
      ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
      ...(parseRate(options.maxErrorRate) !== undefined
        ? { maxErrorRate: parseRate(options.maxErrorRate) }
        : {}),
      ...(parseDuration(options.maxP95Duration) !== undefined
        ? { maxP95DurationMs: parseDuration(options.maxP95Duration) }
        : {}),
      forbidTools: collectList(options.forbidTool),
      requireObservations: collectList(options.requireObservation),
    };

    let runs: Awaited<ReturnType<typeof loadSessionRuns>>["runs"] = [];
    const hasExplicitDir = options.dir !== undefined;
    const hasSuite =
      gateOptions.suitePath !== undefined && gateOptions.suitePath.trim() !== "";
    // Explicit --dir always wins. With --suite and no --dir, defer loading to
    // runGate so thresholds use the suite's configured traces directory.
    const needsRuns =
      hasExplicitDir ||
      (gateHasThresholds(gateOptions) && !hasSuite) ||
      (gateOptions.traceDir !== undefined && !hasSuite);
    if (needsRuns) {
      const traceDir = gateOptions.traceDir ?? resolveTraceDir({ dir: options.dir });
      const loaded = await loadSessionRuns(traceDir);
      runs = loaded.runs;
      gateOptions.traceDir = traceDir;
    }

    const result = await runGate(runs, gateOptions);

    let artifacts: Record<string, string> | undefined;
    if (options.output !== undefined && options.output.trim() !== "") {
      artifacts = await writeArtifacts(result, path.resolve(options.output.trim()));
    }

    const failed = !result.ok;
    if (shouldEmitEvidence(options.evidenceOn, failed)) {
      try {
        const failedCheckRunIds = Array.from(
          new Set(
            result.checks
              .filter((item) => !item.ok && typeof item.runId === "string" && item.runId.length > 0)
              .map((item) => item.runId as string),
          ),
        );
        const runIds =
          failedCheckRunIds.length > 0
            ? failedCheckRunIds
            : runs.length > 0
              ? runs.map((run) => run.runId)
              : (result.suiteResult?.cases
                  .map((item) => item.runId)
                  .filter((id): id is string => typeof id === "string" && id.length > 0) ??
                ["gate"]);
        const sourceContents = new Map<string, string>();
        const seenFiles = new Set<string>();
        for (const run of runs) {
          if (run.filePath) {
            const resolved = path.resolve(run.filePath);
            if (seenFiles.has(resolved)) continue;
            seenFiles.add(resolved);
            try {
              sourceContents.set(run.runId, await readFile(run.filePath, "utf-8"));
            } catch {
              sourceContents.set(run.runId, "");
            }
          }
        }
        const label = runIds[0] ?? "gate";
        const outputDir = resolveEvidenceOutputDir(
          options.evidenceDir,
          `gate-${label}`,
        );
        const written = await writeLocalEvidence({
          outputDir,
          runIds: runIds.length > 0 ? runIds : ["gate"],
          sourceContents,
          ...(gateOptions.traceDir !== undefined ? { dir: gateOptions.traceDir } : {}),
          // aggregateStatus is filled from residual assessment before hashing (#529).
          // Gate pass/fail stays in `gate` / process.exitCode, not aggregateStatus.
          checkResultsJson: `${JSON.stringify(
            {
              aggregateStatus: "UNKNOWN",
              gateStatus: failed ? "fail" : "pass",
              gate: result,
            },
            null,
            2,
          )}\n`,
          summaryText: renderGateReport(result, { format: "markdown" }),
          redactionProfile: parseEvidenceProfile(options.evidenceProfile),
          format: parseEvidenceFormat(options.evidenceFormat),
        });
        if (!options.json && format !== "json") {
          console.log(`Evidence: ${written}`);
        }
        if (artifacts !== undefined) {
          artifacts = { ...artifacts, evidence: written };
        }
      } catch (error) {
        console.error(
          `[AgentInspect] evidence package skipped: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    if (options.json || format === "json") {
      console.log(JSON.stringify({ ...result, artifacts: artifacts ?? null }, null, 2));
    } else if (format === "html") {
      console.log(renderGateReport(result, { format: "html" }));
    } else if (format === "junit") {
      console.log(renderGateReport(result, { format: "junit" }));
    } else if (format === "github") {
      console.log(renderGateReport(result, { format: "github" }));
    } else {
      console.log(renderGateReport(result, { format: "markdown" }));
      if (artifacts !== undefined) {
        console.log("");
        console.log("Artifacts:");
        for (const value of Object.values(artifacts)) console.log(`- ${value}`);
      }
    }

    process.exitCode = result.exitCode;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (options.json) {
      console.log(JSON.stringify({ ok: false, exitCode: 2, error: message }, null, 2));
    } else {
      console.error(`[AgentInspect] gate failed: ${message}`);
    }
    process.exitCode = 2;
  }
}

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { resolveTraceDir, type RedactionProfile } from "@agent-inspect/core/advanced";
import {
  buildRunReport,
  type ReportFormat,
} from "@agent-inspect/core/exporters";

import {
  resolveOutputOption,
  resolveRedactionProfileOption,
} from "./cli-option-aliases.js";
import { readRunTraceEvents } from "./read-run.js";

export interface ReportCommandOptions {
  dir?: string;
  format?: string;
  output?: string;
  out?: string;
  json?: boolean;
  includeAttributes?: boolean;
  noErrors?: boolean;
  noCorrelation?: boolean;
  redactionProfile?: string;
  profile?: string;
  section?: string;
}

function parseReportFormat(s: string | undefined): ReportFormat {
  const v = (s ?? "markdown").trim().toLowerCase();
  if (v === "markdown" || v === "html") {
    return v;
  }
  throw new Error(
    `Unsupported --format "${s ?? ""}". Use markdown or html.`,
  );
}

function parseRedactionProfile(s: string | undefined): RedactionProfile {
  const v = (s ?? "local").trim().toLowerCase();
  if (v === "local" || v === "share" || v === "strict") {
    return v;
  }
  throw new Error(
    `Unsupported --redaction-profile "${s ?? ""}". Use local, share, or strict.`,
  );
}

export async function reportCommand(
  runId: string,
  options: ReportCommandOptions = {},
): Promise<void> {
  const id =
    typeof runId === "string" && runId.trim() !== "" ? runId.trim() : "";
  if (id === "") {
    console.error("Run id is required");
    process.exitCode = 1;
    return;
  }

  let format: ReportFormat;
  let redactionProfile: RedactionProfile;
  try {
    format = parseReportFormat(options.format);
    redactionProfile = parseRedactionProfile(resolveRedactionProfileOption(options));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(msg);
    process.exitCode = 1;
    return;
  }

  const traceDir = resolveTraceDir({ dir: options.dir });
  let events;
  try {
    const result = await readRunTraceEvents(id, traceDir);
    events = result?.events ?? [];
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[AgentInspect] report failed: ${msg}`);
    process.exitCode = 1;
    return;
  }

  if (events.length === 0) {
    console.log(`Run not found: ${id}`);
    console.log(`Trace directory: ${traceDir}`);
    process.exitCode = 1;
    return;
  }

  const result = buildRunReport(events, {
    format,
    includeAttributes: options.includeAttributes === true,
    includeErrors: options.noErrors !== true,
    redactionProfile,
    correlation: !options.noCorrelation,
    ...(options.section ? { section: options.section as never } : {}),
  });

  const resolvedOutput = resolveOutputOption(options);
  const outPath =
    resolvedOutput !== undefined ? path.resolve(resolvedOutput) : undefined;

  if (outPath !== undefined) {
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, result.content, "utf-8");
    const wroteMessage = `Wrote ${result.fileExtension} report to ${outPath}`;
    if (options.json === true) {
      console.error(wroteMessage);
    } else {
      console.log(wroteMessage);
    }
  }

  if (options.json === true) {
    const payload: Record<string, unknown> = {
      format: result.format,
      contentType: result.contentType,
      fileExtension: result.fileExtension,
    };
    if (outPath === undefined) {
      payload.content = result.content;
    } else {
      payload.output = outPath;
    }
    console.log(JSON.stringify(payload, null, 2));
  } else if (outPath === undefined) {
    console.log(result.content);
  }
}

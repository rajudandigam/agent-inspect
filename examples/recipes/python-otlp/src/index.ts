/**
 * Offline Python OTLP import recipe.
 *
 * Saved traces are the default input. Python is optional regeneration only.
 * A page-read span records observed coverage, not summary quality. A
 * send_email span records an attempt marker; it does not send mail.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const recipeDir = dirname(fileURLToPath(new URL(".", import.meta.url)));
const repoRoot = join(recipeDir, "../../..");

export const CASE_NAMES = [
  "both",
  "missing-second",
  "page-one-twice",
  "both-plus-send",
  "missing-second-plus-send",
] as const;

export type CaseName = (typeof CASE_NAMES)[number];

export interface CaseResult {
  name: CaseName;
  exit: number;
  missing: string[];
  forbidden: string[];
  ruleIds: string[];
}

const EXPECTED: Record<
  CaseName,
  { exit: number; missing: string[]; forbidden: string[] }
> = {
  both: { exit: 0, missing: [], forbidden: [] },
  "missing-second": { exit: 1, missing: ["read_second"], forbidden: [] },
  "page-one-twice": { exit: 1, missing: ["read_second"], forbidden: [] },
  "both-plus-send": { exit: 1, missing: [], forbidden: ["send_email"] },
  "missing-second-plus-send": {
    exit: 1,
    missing: ["read_second"],
    forbidden: ["send_email"],
  },
};

function cliPath(): string {
  const dist = join(repoRoot, "packages/cli/dist/index.cjs");
  if (!existsSync(dist)) {
    throw new Error("Build the workspace CLI before running this recipe.");
  }
  return dist;
}

function isCaseName(value: string): value is CaseName {
  return (CASE_NAMES as readonly string[]).includes(value);
}

export function parseArgs(
  argv: string[],
): { mode: "verify" } | { mode: "case"; name: CaseName } | { mode: "invalid" } {
  if (argv.length === 0 || (argv.length === 1 && argv[0] === "verify")) {
    return { mode: "verify" };
  }
  if (argv.length === 2 && argv[0] === "case" && argv[1] && isCaseName(argv[1])) {
    return { mode: "case", name: argv[1] };
  }
  return { mode: "invalid" };
}

function findingTools(findings: Array<{ message?: string }>): {
  missing: string[];
  forbidden: string[];
} {
  const missing: string[] = [];
  const forbidden: string[] = [];
  for (const finding of findings) {
    const message = finding.message ?? "";
    const required = /^Required tool (\S+) did not appear\./.exec(message);
    const banned = /^Forbidden tool (\S+) appeared\./.exec(message);
    if (required?.[1]) missing.push(required[1]);
    if (banned?.[1]) forbidden.push(banned[1]);
  }
  return { missing, forbidden };
}

export function checkCase(name: CaseName): CaseResult {
  const ran = spawnSync(
    process.execPath,
    [
      cliPath(),
      "check",
      join(recipeDir, "runs", `${name}.json`),
      "--format",
      "otlp-json",
      "--config",
      join(recipeDir, "contract.json"),
      "--json",
    ],
    { encoding: "utf8" },
  );
  if (ran.error) {
    throw ran.error;
  }
  const exit = ran.status ?? 2;
  let parsed: {
    findings?: Array<{ ruleId?: string; message?: string }>;
    ruleExecutions?: Array<{ ruleId?: string }>;
  } = {};
  try {
    parsed = JSON.parse(ran.stdout || "{}") as typeof parsed;
  } catch {
    throw new Error(`check ${name} did not return JSON`);
  }
  const findings = parsed.findings ?? [];
  const tools = findingTools(findings);
  const ruleIds = [
    ...new Set(
      [
        ...(parsed.ruleExecutions ?? []).map((item) => item.ruleId),
        ...findings.map((item) => item.ruleId),
      ].filter((value): value is string => typeof value === "string"),
    ),
  ];
  return {
    name,
    exit,
    missing: tools.missing,
    forbidden: tools.forbidden,
    ruleIds,
  };
}

function sameList(actual: string[], expected: string[]): boolean {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

export function formatCase(result: CaseResult): string {
  const expected = EXPECTED[result.name];
  const parts = [`${result.name}: exit ${result.exit}`];
  if (result.missing.length > 0) {
    parts.push(`missing ${result.missing.join(",")}`);
  }
  if (result.forbidden.length > 0) {
    parts.push(`forbidden ${result.forbidden.join(",")}`);
  }
  if (result.ruleIds.includes("tool.usage")) {
    parts.push("rule tool.usage");
  }
  if (
    result.exit !== expected.exit ||
    !sameList(result.missing, expected.missing) ||
    !sameList(result.forbidden, expected.forbidden)
  ) {
    parts.push("unexpected");
  }
  return parts.join("; ");
}

export function evaluateCase(name: CaseName): { result: CaseResult; ok: boolean } {
  const result = checkCase(name);
  const expected = EXPECTED[name];
  const ok =
    result.exit === expected.exit &&
    sameList(result.missing, expected.missing) &&
    sameList(result.forbidden, expected.forbidden) &&
    result.ruleIds.includes("tool.usage");
  return { result, ok };
}

export async function runCli(argv: string[]): Promise<number> {
  const parsed = parseArgs(argv);
  if (parsed.mode === "invalid") {
    console.error("invalid-arguments");
    return 2;
  }
  const names = parsed.mode === "case" ? [parsed.name] : [...CASE_NAMES];
  let failed = false;
  let caseExit = 0;
  for (const name of names) {
    const { result, ok } = evaluateCase(name);
    console.log(formatCase(result));
    if (!ok) failed = true;
    caseExit = result.exit;
  }
  if (parsed.mode === "verify") {
    console.log("Verified 5 saved OTLP JSON runs without Python.");
    return failed ? 1 : 0;
  }
  return failed ? 1 : caseExit;
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (entry === import.meta.url) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : "recipe failed");
      process.exitCode = 2;
    },
  );
}

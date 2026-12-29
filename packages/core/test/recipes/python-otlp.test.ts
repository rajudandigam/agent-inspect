import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  CASE_NAMES,
  evaluateCase,
  parseArgs,
} from "../../../../examples/recipes/python-otlp/src/index.js";

const recipeDir = fileURLToPath(
  new URL("../../../../examples/recipes/python-otlp", import.meta.url),
);

function runRecipe(args: string[], cwd = recipeDir) {
  return spawnSync(
    join(recipeDir, "node_modules/.bin/tsx"),
    [join(recipeDir, "src/index.ts"), ...args],
    {
      cwd,
      encoding: "utf8",
      timeout: 20000,
    },
  );
}

describe("python-otlp", () => {
  it("keeps genuine OTLP JSON with hex IDs and numeric enums", () => {
    for (const name of CASE_NAMES) {
      const document = JSON.parse(
        readFileSync(join(recipeDir, "runs", `${name}.json`), "utf8"),
      ) as {
        resourceSpans: Array<{
          scopeSpans: Array<{
            spans: Array<{
              traceId: string;
              spanId: string;
              kind: number;
              startTimeUnixNano: string;
              status: { code: number };
              attributes: Array<{ key: string; value: { stringValue?: string } }>;
            }>;
          }>;
        }>;
      };
      const spans = document.resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
      expect(spans.length).toBeGreaterThan(1);
      for (const span of spans) {
        expect(span.traceId).toMatch(/^[0-9a-f]{32}$/);
        expect(span.spanId).toMatch(/^[0-9a-f]{16}$/);
        expect(span.kind).toBe(1);
        expect(span.status.code).toBe(1);
        expect(span.startTimeUnixNano).toMatch(/^[0-9]+$/);
      }
      const toolNames = spans.flatMap((span) =>
        span.attributes
          .filter((attribute) => attribute.key === "gen_ai.tool.name")
          .map((attribute) => attribute.value.stringValue),
      );
      expect(toolNames.length).toBeGreaterThan(0);
    }
  });

  it("covers the five saved cases with independent required and forbidden findings", () => {
    const expected: Record<string, { exit: number; missing: string[]; forbidden: string[] }> = {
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
    for (const name of CASE_NAMES) {
      const { result, ok } = evaluateCase(name);
      expect(ok, name).toBe(true);
      expect(result.exit).toBe(expected[name]?.exit);
      expect(result.missing).toEqual(expected[name]?.missing);
      expect(result.forbidden).toEqual(expected[name]?.forbidden);
      expect(result.ruleIds).toContain("tool.usage");
    }
  });

  it("runs the default command from another working directory", () => {
    const other = mkdtempSync(join(tmpdir(), "python-otlp-"));
    const ran = runRecipe([], other);
    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stdout).toContain("Verified 5 saved OTLP JSON runs without Python.");
    expect(ran.stdout).toContain("missing-second-plus-send: exit 1; missing read_second; forbidden send_email; rule tool.usage");
  });

  it("returns 2 for invalid arguments", () => {
    expect(parseArgs(["case", "both", "--typo"])).toEqual({ mode: "invalid" });
    const ran = runRecipe(["case", "both", "--typo"]);
    expect(ran.status).toBe(2);
    expect(ran.stderr).toContain("invalid-arguments");
  });

  it("forwards the documented CLI check exits for each saved case", () => {
    const expected: Array<[string, number]> = [
      ["both", 0],
      ["missing-second", 1],
      ["page-one-twice", 1],
      ["both-plus-send", 1],
      ["missing-second-plus-send", 1],
    ];
    for (const [name, exit] of expected) {
      const ran = spawnSync(
        process.execPath,
        [
          join(recipeDir, "../../../packages/cli/dist/index.cjs"),
          "check",
          join(recipeDir, "runs", `${name}.json`),
          "--format",
          "otlp-json",
          "--config",
          join(recipeDir, "contract.json"),
        ],
        { encoding: "utf8" },
      );
      expect(ran.status, `${name}: ${ran.stderr}`).toBe(exit);
    }
    expect(runRecipe(["case", "both"]).status).toBe(0);
    expect(runRecipe(["case", "missing-second"]).status).toBe(1);
  });
});

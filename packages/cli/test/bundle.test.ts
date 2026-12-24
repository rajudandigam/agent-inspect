import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveRedactionProfile } from "@agent-inspect/core/advanced";
import { createRedactionProfile } from "@agent-inspect/redact";

import { bundleCommand } from "../src/bundle.js";
import { bundleVerifyCommand } from "../src/bundle-verify.js";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, "../../..");
const cliDist = path.join(repoRoot, "packages/cli/dist/index.cjs");
const builtCliHasBundleCommand =
  existsSync(cliDist) &&
  readFileSync(cliDist, "utf-8").includes("bundle requires a run id");

function jsonl(...rows: unknown[]): string {
  return `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;
}

function event(
  eventId: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    schemaVersion: "0.2",
    eventId,
    runId: "run-bundle-safe",
    kind: "RUN",
    name: "bundle-safe",
    status: "ok",
    timestamp: "2026-06-26T00:00:00.000Z",
    confidence: "explicit",
    source: { type: "manual" },
    ...overrides,
  };
}

async function writeTrace(dir: string, name: string, rows: unknown[]): Promise<void> {
  await writeFile(path.join(dir, name), jsonl(...rows), "utf-8");
}

async function readTreeText(dir: string): Promise<string> {
  const entries = await readdir(dir, { withFileTypes: true });
  const parts: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      parts.push(await readTreeText(full));
    } else {
      parts.push(await readFile(full, "utf-8"));
    }
  }
  return parts.join("\n");
}

describe("bundle command", () => {
  let tmp: string;
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-bundle-"));
    process.exitCode = 0;
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(async () => {
    process.exitCode = 0;
    vi.restoreAllMocks();
    await rm(tmp, { recursive: true, force: true });
  });

  it("writes a share-safe bundle folder for a clean trace", async () => {
    await writeTrace(tmp, "run-bundle-safe.jsonl", [event("event-a")]);
    const outputDir = path.join(tmp, "bundle-out");

    await bundleCommand("run-bundle-safe", { dir: tmp, out: outputDir, json: true });

    expect(process.exitCode ?? 0).toBe(0);
    const payload = JSON.parse(String(logSpy.mock.calls[0]?.[0])) as {
      ok: boolean;
      metadata: { safeStatus: string; files: string[] };
    };
    expect(payload.ok).toBe(true);
    expect(payload.metadata.safeStatus).toBe("SAFE");
    expect(payload.metadata.files).toEqual(
      expect.arrayContaining([
        "trace.html",
        "trace.jsonl",
        "summary.md",
        "metadata.json",
        "evidence.json",
        "evidence.html",
      ]),
    );
    expect(await readFile(path.join(outputDir, "summary.md"), "utf-8")).toContain(
      "AgentInspect trace bundle",
    );
    const evidenceHtml = await readFile(path.join(outputDir, "evidence.html"), "utf-8");
    expect(evidenceHtml).toContain("Content-Security-Policy");
    expect(evidenceHtml).toContain("run-bundle-safe");
    expect(evidenceHtml).toContain('id="view-tree"');
    expect(evidenceHtml).toContain('id="view-timeline"');
    expect(evidenceHtml).toContain('id="view-causal"');
    expect(evidenceHtml).toContain('id="view-contracts"');
    expect(evidenceHtml).toContain('id="view-outcomes"');
    expect(evidenceHtml).toContain('id="view-diff"');
    expect(evidenceHtml).toContain('id="view-safety"');
    expect(evidenceHtml).toContain('id="view-provenance"');
    expect(evidenceHtml).toContain('id="view-tools-llm"');
    const evidence = JSON.parse(
      await readFile(path.join(outputDir, "evidence.json"), "utf-8"),
    ) as {
      evidenceFormatVersion: string;
      files: { path: string; sha256: string }[];
    };
    expect(evidence.evidenceFormatVersion).toBe("1.0");
    expect(evidence.files.some((f) => f.path === "evidence.html")).toBe(true);
    expect(evidence.files.every((f) => f.path !== "evidence.json")).toBe(true);
  });

  it("allows redactable secrets when the artifact assessment is safe", async () => {
    const secret = "sk-bundleRedactedSecret1234567890";
    await writeTrace(tmp, "run-bundle-redactable.jsonl", [
      event("event-a", {
        runId: "run-bundle-redactable",
        attributes: { apiKey: secret },
      }),
    ]);
    const outputDir = path.join(tmp, "bundle-redactable");

    await bundleCommand("run-bundle-redactable", { dir: tmp, out: outputDir, json: true });
    expect(process.exitCode ?? 0).toBe(0);
    const payload = JSON.parse(String(logSpy.mock.calls[0]?.[0])) as {
      ok: boolean;
      checks?: { runs?: { status?: string; sourceStatus?: string }[] };
    };
    expect(payload.ok).toBe(true);
    expect(payload.checks?.runs?.[0]?.sourceStatus).toBe("UNSAFE");
    expect(["SAFE", "SAFE WITH WARNINGS"]).toContain(payload.checks?.runs?.[0]?.status);
    const bundled = await readFile(path.join(outputDir, "trace.jsonl"), "utf-8");
    expect(bundled).not.toContain(secret);
  });

  it("refuses traces whose redacted artifact remains unsafe unless --allow-unsafe", async () => {
    const prompt = "raw prompt must remain blocked after share redaction";
    await writeTrace(tmp, "run-bundle-unsafe.jsonl", [
      event("event-a", {
        runId: "run-bundle-unsafe",
        attributes: { prompt },
      }),
    ]);
    const outputDir = path.join(tmp, "bundle-unsafe");

    await bundleCommand("run-bundle-unsafe", { dir: tmp, out: outputDir });
    // v6.7.4-6 / v6.9-6: artifact-unsafe refusal must be nonzero.
    expect(process.exitCode).toBe(1);
    expect(process.exitCode).not.toBe(0);
    expect(errSpy.mock.calls.some((call) => String(call[0]).includes("refused"))).toBe(true);

    process.exitCode = 0;
    await bundleCommand("run-bundle-unsafe", {
      dir: tmp,
      out: outputDir,
      allowUnsafe: true,
    });
    expect(process.exitCode ?? 0).toBe(0);
    expect(await readFile(path.join(outputDir, "metadata.json"), "utf-8")).toContain(
      "run-bundle-unsafe",
    );
  });

  it("does not mutate the source trace file", async () => {
    const tracePath = path.join(tmp, "run-bundle-mtime.jsonl");
    await writeFile(
      tracePath,
      jsonl(event("event-a", { runId: "run-bundle-mtime" })),
      "utf-8",
    );
    const before = (await stat(tracePath)).mtimeMs;
    const outputDir = path.join(tmp, "bundle-mtime");

    await bundleCommand("run-bundle-mtime", { dir: tmp, out: outputDir });
    const after = (await stat(tracePath)).mtimeMs;
    expect(after).toBe(before);
  });

  it("strict bundle removes stack canaries from every derived file and leaves the source bytes", async () => {
    const message = "synthetic-private-sentence-uduak";
    const pathCanary = "/tmp/synthetic-private/uduak-secret.txt";
    const stack = `Error: ${message}\n    at frame (${pathCanary}:1:1)`;
    const tracePath = path.join(tmp, "run-strict-stack.jsonl");
    const source = jsonl(
      event("event-a", {
        runId: "run-strict-stack",
        status: "error",
        error: { message, name: "Error" },
        attributes: {
          errorStack: stack,
          stackTrace: stack,
          cause: { message, stack },
          copies: [{ stack, errorStack: stack, stackTrace: stack }],
          operationId: "tenant-residual-not-a-stack",
        },
      }),
    );
    await writeFile(tracePath, source, "utf-8");
    const before = createHash("sha256").update(source).digest("hex");
    const outputDir = path.join(tmp, "bundle-strict-stack");

    await bundleCommand("run-strict-stack", {
      dir: tmp,
      out: outputDir,
      profile: "strict",
      json: true,
    });

    expect(process.exitCode ?? 0).toBe(0);
    const after = createHash("sha256")
      .update(await readFile(tracePath, "utf-8"))
      .digest("hex");
    expect(after).toBe(before);
    expect(await readFile(tracePath, "utf-8")).toContain(pathCanary);

    const derived = await readTreeText(outputDir);
    expect(derived).not.toContain(message);
    expect(derived).not.toContain(pathCanary);
    expect(derived).toContain("tenant-residual-not-a-stack");
    expect(derived).not.toContain("stackPolicySatisfied");

    const coreKeys = resolveRedactionProfile("strict").extraKeys;
    const redactKeys = createRedactionProfile("strict").extraKeys;
    for (const key of ["stack", "errorStack", "stackTrace"]) {
      expect(coreKeys).toContain(key);
      expect(redactKeys).toContain(key);
    }
  });

  it("strips .zip suffix from --out to a folder path", async () => {
    await writeTrace(tmp, "run-bundle-zip.jsonl", [
      event("event-a", { runId: "run-bundle-zip" }),
    ]);
    const outputDir = path.join(tmp, "bundle.zip");

    await bundleCommand("run-bundle-zip", { dir: tmp, out: outputDir });
    expect(existsSync(path.join(tmp, "bundle", "metadata.json"))).toBe(true);
    expect(existsSync(outputDir)).toBe(false);
  });

  it("writes html format with evidence sidecar only", async () => {
    await writeTrace(tmp, "run-bundle-html.jsonl", [
      event("event-a", { runId: "run-bundle-html" }),
    ]);
    const outputDir = path.join(tmp, "html-out");
    await bundleCommand("run-bundle-html", {
      dir: tmp,
      out: outputDir,
      format: "html",
      json: true,
    });
    expect(process.exitCode ?? 0).toBe(0);
    expect(existsSync(path.join(outputDir, "evidence.html"))).toBe(true);
    expect(existsSync(path.join(outputDir, "evidence.json"))).toBe(true);
    expect(existsSync(path.join(outputDir, "metadata.json"))).toBe(false);
    await bundleVerifyCommand(outputDir, { json: true });
    expect(process.exitCode ?? 0).toBe(0);
  });

  it("records a custom HTML filename in the sidecar manifest and verifies the containing directory", async () => {
    await writeTrace(tmp, "run-bundle-html-custom.jsonl", [
      event("event-a", { runId: "run-bundle-html-custom" }),
    ]);
    const htmlDir = path.join(tmp, "html-custom");
    await mkdir(htmlDir, { recursive: true });
    const htmlPath = path.join(htmlDir, "review copy.html");
    await bundleCommand("run-bundle-html-custom", {
      dir: tmp,
      out: htmlPath,
      format: "html",
      json: true,
    });
    expect(process.exitCode ?? 0).toBe(0);
    expect(existsSync(htmlPath)).toBe(true);
    expect(existsSync(path.join(htmlDir, "evidence.html"))).toBe(false);
    const manifest = JSON.parse(await readFile(path.join(htmlDir, "evidence.json"), "utf-8")) as {
      files: { path: string }[];
    };
    expect(manifest.files.map((file) => file.path)).toEqual(["review copy.html"]);

    await bundleVerifyCommand(htmlDir, { json: true });
    expect(process.exitCode ?? 0).toBe(0);

    process.exitCode = 0;
    await bundleCommand("run-bundle-html-custom", {
      dir: tmp,
      out: htmlPath,
      format: "html",
      json: true,
    });
    expect(process.exitCode).toBe(1);
    expect(await readFile(path.join(htmlDir, "evidence.json"), "utf-8")).toContain("review copy.html");

    const originalHtml = await readFile(htmlPath, "utf-8");
    process.exitCode = 0;
    await rm(htmlPath);
    await bundleVerifyCommand(htmlDir, { json: true });
    expect(process.exitCode).toBe(1);
    const missing = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
      ok: boolean;
      issues: { code: string }[];
    };
    expect(missing.ok).toBe(false);
    expect(missing.issues.some((issue) => issue.code === "file_missing")).toBe(true);
    await writeFile(htmlPath, originalHtml, "utf-8");

    process.exitCode = 0;
    await writeFile(htmlPath, `${originalHtml}\n`, "utf-8");
    await bundleVerifyCommand(htmlDir);
    expect(process.exitCode).toBe(1);

    process.exitCode = 0;
    await writeFile(path.join(htmlDir, "extra.txt"), "unexpected\n", "utf-8");
    await bundleVerifyCommand(htmlDir, { json: true });
    const unexpected = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
      ok: boolean;
      issues: { code: string }[];
    };
    expect(unexpected.ok).toBe(false);
    expect(unexpected.issues.some((issue) => issue.code === "file_unexpected")).toBe(true);
  });

  it("refuses unsupported custom HTML names before writing a sidecar", async () => {
    await writeTrace(tmp, "run-bundle-html-bad.jsonl", [
      event("event-a", { runId: "run-bundle-html-bad" }),
    ]);
    const badDir = path.join(tmp, "html-bad");
    await mkdir(badDir, { recursive: true });
    await bundleCommand("run-bundle-html-bad", {
      dir: tmp,
      out: path.join(badDir, ".html"),
      format: "html",
      json: true,
    });
    expect(process.exitCode).toBe(1);
    expect(existsSync(path.join(badDir, "evidence.json"))).toBe(false);
    expect(existsSync(path.join(badDir, ".html"))).toBe(false);
  });

  it.each(["share", "strict"] as const)(
    "removes IBAN and private home-path markers from %s directory, zip, and html bundles",
    async (profile) => {
      const iban = "IT60X0542811101000000123456";
      const windowsPath = "C:\\Users\\ExampleQA\\test-docs\\sample.txt";
      const unixPath = "/Users/ExampleQA/test-docs/sample.txt";
      const homePath = "/home/ExampleQA/docs/note.txt";
      const label = "PUBLIC-FIXTURE";
      const runId = `run-bundle-markers-${profile}`;
      const tracePath = path.join(tmp, `${runId}.jsonl`);
      const source = jsonl(
        event("event-lookup", {
          runId,
          name: "lookup",
          attributes: {
            beneficiaryIban: iban,
            sourcePath: windowsPath,
            apiKey: "TEST_ONLY_DO_NOT_KEEP",
            label,
          },
        }),
        event("event-emit", {
          runId,
          name: "emit",
          error: { message: `wrote ${homePath}`, name: "Error" },
          attributes: {
            unixPath,
            label,
          },
        }),
      );
      await writeFile(tracePath, source, "utf-8");
      const before = createHash("sha256").update(source).digest("hex");

      const outputDir = path.join(tmp, `bundle-markers-${profile}`);
      await bundleCommand(runId, {
        dir: tmp,
        out: outputDir,
        profile,
        json: true,
      });
      expect(process.exitCode ?? 0).toBe(0);
      const payload = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
        ok: boolean;
        checks?: { aggregateStatus?: string };
      };
      expect(payload.ok).toBe(true);
      expect(["SAFE", "SAFE WITH WARNINGS"]).toContain(payload.checks?.aggregateStatus);

      const after = createHash("sha256")
        .update(await readFile(tracePath, "utf-8"))
        .digest("hex");
      expect(after).toBe(before);
      expect(await readFile(tracePath, "utf-8")).toContain(iban);
      expect(await readFile(tracePath, "utf-8")).toContain("ExampleQA");

      const derived = await readTreeText(outputDir);
      expect(derived).not.toContain(iban);
      expect(derived).not.toContain("ExampleQA");
      expect(derived).not.toContain("TEST_ONLY_DO_NOT_KEEP");
      expect(derived).toContain(label);
      expect(derived).toContain("event-lookup");
      expect(derived).toContain("event-emit");
      const packedJsonl = await readFile(path.join(outputDir, "trace.jsonl"), "utf-8");
      const assetJsonl = await readFile(
        path.join(outputDir, "assets", "runs", `${runId}.jsonl`),
        "utf-8",
      );
      expect(packedJsonl).toContain(label);
      expect(assetJsonl).toContain(label);
      expect(packedJsonl).toContain("event-lookup");
      expect(assetJsonl).toContain("event-emit");
      expect(existsSync(path.join(outputDir, "evidence.json"))).toBe(true);
      expect(await readFile(path.join(outputDir, "trace.html"), "utf-8")).not.toContain(iban);

      await bundleVerifyCommand(outputDir, { json: true });
      expect(process.exitCode ?? 0).toBe(0);
      const verified = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
        ok: boolean;
        status: string;
      };
      expect(verified.ok).toBe(true);
      expect(verified.status).toBe("pass");

      await writeFile(path.join(outputDir, "trace.jsonl"), `${packedJsonl}\n`, "utf-8");
      await bundleVerifyCommand(outputDir);
      expect(process.exitCode).toBe(1);

      process.exitCode = 0;
      const zipPath = path.join(tmp, `bundle-markers-${profile}.zip`);
      await bundleCommand(runId, {
        dir: tmp,
        out: zipPath,
        profile,
        format: "zip",
        json: true,
      });
      expect(process.exitCode ?? 0).toBe(0);
      const zipText = readFileSync(zipPath).toString("utf8");
      expect(zipText).not.toContain(iban);
      expect(zipText).not.toContain("ExampleQA");
      expect(zipText).toContain(label);
      expect(zipText).toContain("event-lookup");

      process.exitCode = 0;
      const htmlDir = path.join(tmp, `bundle-markers-html-${profile}`);
      await bundleCommand(runId, {
        dir: tmp,
        out: htmlDir,
        profile,
        format: "html",
        json: true,
      });
      expect(process.exitCode ?? 0).toBe(0);
      const htmlTree = await readTreeText(htmlDir);
      expect(htmlTree).not.toContain(iban);
      expect(htmlTree).not.toContain("ExampleQA");
      expect(existsSync(path.join(htmlDir, "evidence.html"))).toBe(true);
      expect(existsSync(path.join(htmlDir, "evidence.json"))).toBe(true);
      await bundleVerifyCommand(htmlDir, { json: true });
      expect(process.exitCode ?? 0).toBe(0);
    },
  );

  it("writes zip format archive", async () => {
    await writeTrace(tmp, "run-bundle-zipfmt.jsonl", [
      event("event-a", { runId: "run-bundle-zipfmt" }),
    ]);
    const zipPath = path.join(tmp, "out-bundle.zip");
    await bundleCommand("run-bundle-zipfmt", {
      dir: tmp,
      out: zipPath,
      format: "zip",
      json: true,
    });
    expect(process.exitCode ?? 0).toBe(0);
    expect(existsSync(zipPath)).toBe(true);
    const bytes = readFileSync(zipPath);
    expect(bytes.subarray(0, 2).toString("utf8")).toBe("PK");
  });
});

describe.skipIf(!builtCliHasBundleCommand)("built bundle CLI", () => {
  it("includes bundle command in dist", () => {
    expect(builtCliHasBundleCommand).toBe(true);
  });

  it("removes share markers from a built directory bundle", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-bundle-built-"));
    try {
      const iban = "IT60X0542811101000000123456";
      const runId = "run-bundle-built-markers";
      await writeFile(
        path.join(tmp, `${runId}.jsonl`),
        jsonl(
          event("event-lookup", {
            runId,
            attributes: {
              beneficiaryIban: iban,
              sourcePath: "C:\\Users\\ExampleQA\\test-docs\\sample.txt",
              label: "PUBLIC-FIXTURE",
            },
          }),
        ),
        "utf-8",
      );
      const out = path.join(tmp, "out");
      const child = spawnSync(
        process.execPath,
        [cliDist, "bundle", runId, "--dir", tmp, "--out", out, "--profile", "share", "--json"],
        { encoding: "utf-8", env: { ...process.env, NODE_OPTIONS: "" } },
      );
      expect(child.error, child.stderr).toBeUndefined();
      expect(child.status, `${child.stdout}\n${child.stderr}`).toBe(0);
      const derived = await readFile(path.join(out, "trace.jsonl"), "utf-8");
      expect(derived).not.toContain(iban);
      expect(derived).not.toContain("ExampleQA");
      expect(derived).toContain("PUBLIC-FIXTURE");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("writes a custom HTML basename that the built CLI can verify", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-bundle-built-html-"));
    try {
      const runId = "run-bundle-built-html";
      await writeFile(
        path.join(tmp, `${runId}.jsonl`),
        jsonl(event("event-a", { runId })),
        "utf-8",
      );
      const htmlDir = path.join(tmp, "html-out");
      await mkdir(htmlDir, { recursive: true });
      const htmlPath = path.join(htmlDir, "review copy.html");
      const write = spawnSync(
        process.execPath,
        [
          cliDist,
          "bundle",
          runId,
          "--dir",
          tmp,
          "--out",
          htmlPath,
          "--format",
          "html",
          "--json",
        ],
        { encoding: "utf-8", env: { ...process.env, NODE_OPTIONS: "" } },
      );
      expect(write.error, write.stderr).toBeUndefined();
      expect(write.status, `${write.stdout}\n${write.stderr}`).toBe(0);
      expect(existsSync(htmlPath)).toBe(true);
      const manifest = JSON.parse(readFileSync(path.join(htmlDir, "evidence.json"), "utf-8")) as {
        files: { path: string }[];
      };
      expect(manifest.files.map((file) => file.path)).toEqual(["review copy.html"]);

      const verify = spawnSync(
        process.execPath,
        [cliDist, "bundle", "verify", htmlDir, "--json"],
        { encoding: "utf-8", env: { ...process.env, NODE_OPTIONS: "" } },
      );
      expect(verify.error, verify.stderr).toBeUndefined();
      expect(verify.status, `${verify.stdout}\n${verify.stderr}`).toBe(0);
      const payload = JSON.parse(verify.stdout) as { ok: boolean };
      expect(payload.ok).toBe(true);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

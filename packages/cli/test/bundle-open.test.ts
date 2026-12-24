import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { openBrowserMock } = vi.hoisted(() => ({
  openBrowserMock: vi.fn(async () => ({ ok: true })),
}));

vi.mock("../src/browser-open.js", () => ({
  openInDefaultBrowser: openBrowserMock,
}));

import { bundleCommand } from "../src/bundle.js";
import { bundleOpenCommand } from "../src/bundle-open.js";

function jsonl(...rows: unknown[]): string {
  return `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;
}

function event(eventId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "0.2",
    eventId,
    runId: "run-bundle-open",
    kind: "RUN",
    name: "bundle-open",
    status: "ok",
    timestamp: "2026-06-26T00:00:00.000Z",
    confidence: "explicit",
    source: { type: "manual" },
    ...overrides,
  };
}

describe("bundle open command", () => {
  let tmp: string;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "agent-inspect-bundle-open-"));
    process.exitCode = 0;
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    openBrowserMock.mockClear();
    openBrowserMock.mockResolvedValue({ ok: true });
    await writeFile(
      path.join(tmp, "run-bundle-open.jsonl"),
      jsonl(event("event-a")),
      "utf-8",
    );
  });

  afterEach(async () => {
    process.exitCode = 0;
    vi.restoreAllMocks();
    await rm(tmp, { recursive: true, force: true });
  });

  it("opens the default evidence.html sidecar directory", async () => {
    const htmlDir = path.join(tmp, "html-default");
    await bundleCommand("run-bundle-open", {
      dir: tmp,
      out: htmlDir,
      format: "html",
      json: true,
    });
    expect(process.exitCode ?? 0).toBe(0);

    process.exitCode = 0;
    await bundleOpenCommand(htmlDir, { json: true });
    expect(process.exitCode ?? 0).toBe(0);
    const payload = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
      ok: boolean;
      path: string;
    };
    expect(payload.ok).toBe(true);
    expect(payload.path).toBe(path.join(htmlDir, "evidence.html"));
    expect(openBrowserMock).toHaveBeenCalledWith(
      pathToFileURL(path.join(htmlDir, "evidence.html")).href,
    );
  });

  it("opens a custom HTML basename after verifying the sidecar directory", async () => {
    const htmlDir = path.join(tmp, "html-custom");
    const htmlPath = path.join(htmlDir, "review copy.html");
    await bundleCommand("run-bundle-open", {
      dir: tmp,
      out: htmlPath,
      format: "html",
      json: true,
    });
    expect(process.exitCode ?? 0).toBe(0);

    process.exitCode = 0;
    await bundleOpenCommand(htmlPath, { json: true });
    expect(process.exitCode ?? 0).toBe(0);
    const fromFile = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
      ok: boolean;
      path: string;
    };
    expect(fromFile.ok).toBe(true);
    expect(fromFile.path).toBe(htmlPath);

    process.exitCode = 0;
    await bundleOpenCommand(htmlDir, { json: true });
    expect(process.exitCode ?? 0).toBe(0);
    const fromDir = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as {
      ok: boolean;
      path: string;
    };
    expect(fromDir.ok).toBe(true);
    expect(fromDir.path).toBe(htmlPath);
  });
});

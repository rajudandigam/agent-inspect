import { afterEach, describe, expect, it, vi } from "vitest";

import { createInspector } from "../src/inspector.js";
import { memoryWriter } from "../src/writers/index.js";

const EXPECTED =
  '[AgentInspect] createInspector: traceDir alone does not write trace files. Pass writer: fileWriter({ dir }) using fileWriter from "agent-inspect/writers".';

describe("createInspector traceDir without a writer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns once with a static message that points to fileWriter", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createInspector({ traceDir: ".agent-inspect" });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toBe(EXPECTED);
  });

  it("never echoes the caller's traceDir or its line breaks", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const syntheticDir = "/home/PATH_MARKER_USER/PROJECT_MARKER\nFORGED_LOG_LINE";
    createInspector({ traceDir: syntheticDir });
    expect(spy).toHaveBeenCalledTimes(1);
    const message = String(spy.mock.calls[0]?.[0]);
    expect(message).toBe(EXPECTED);
    expect(message).not.toContain("PATH_MARKER_USER");
    expect(message).not.toContain("PROJECT_MARKER");
    expect(message).not.toContain("FORGED_LOG_LINE");
    expect(message).not.toMatch(/[\r\n]/);
  });

  it("warns when a JavaScript caller passes writer: null", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createInspector({
      traceDir: ".agent-inspect",
      writer: null as unknown as undefined,
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("does not warn when a writer is passed", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createInspector({ traceDir: ".agent-inspect", writer: memoryWriter() });
    expect(spy).not.toHaveBeenCalled();
  });

  it("does not warn when disabled or when traceDir is omitted or blank", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createInspector({ traceDir: ".agent-inspect", enabled: false });
    createInspector({});
    createInspector({ traceDir: "   " });
    expect(spy).not.toHaveBeenCalled();
  });
});

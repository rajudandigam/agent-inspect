import { afterEach, describe, expect, it, vi } from "vitest";

import { createInspector } from "../src/inspector.js";
import { memoryWriter } from "../src/writers/index.js";

describe("createInspector traceDir without writer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns that traceDir alone does not persist traces", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createInspector({ traceDir: ".agent-inspect" });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]?.[0])).toContain("fileWriter");
  });

  it("does not warn when a writer is passed", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createInspector({ traceDir: ".agent-inspect", writer: memoryWriter() });
    expect(spy).not.toHaveBeenCalled();
  });

  it("does not warn when disabled or when traceDir is omitted", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createInspector({ traceDir: ".agent-inspect", enabled: false });
    createInspector({});
    expect(spy).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";

import {
  AI_SDK_MATRIX_PEERS,
  evaluateAiSdkMatrix,
} from "./ai-sdk-peer-matrix.mjs";

function passingRows() {
  return AI_SDK_MATRIX_PEERS.map((peer) => ({
    peer: peer.id,
    status: "pass",
    required: true,
  }));
}

describe("AI SDK peer matrix evaluation", () => {
  it("requires exactly one passing result per promised peer", () => {
    expect(evaluateAiSdkMatrix(passingRows()).ok).toBe(true);
  });

  it("fails when a required row fails", () => {
    const rows = passingRows();
    rows[0] = { ...rows[0], status: "fail" };
    const result = evaluateAiSdkMatrix(rows);
    expect(result.ok).toBe(false);
    expect(result.failures.join("\n")).toContain("ai-6.0.111");
  });

  it("fails when a required row disappears", () => {
    const rows = passingRows().filter((row) => row.peer !== "ai-7.1.20");
    const result = evaluateAiSdkMatrix(rows);
    expect(result.ok).toBe(false);
    expect(result.failures.join("\n")).toContain("ai-7.1.20");
  });

  it("fails when a required row is duplicated", () => {
    const rows = [...passingRows(), passingRows()[1]];
    const result = evaluateAiSdkMatrix(rows);
    expect(result.ok).toBe(false);
    expect(result.failures.join("\n")).toContain("exactly one result");
  });

  it("does not treat a blocked required row as a pass", () => {
    const rows = passingRows();
    rows[3] = { ...rows[3], status: "blocked" };
    expect(evaluateAiSdkMatrix(rows).ok).toBe(false);
  });
});

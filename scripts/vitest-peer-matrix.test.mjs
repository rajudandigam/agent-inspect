import { describe, expect, it } from "vitest";

import {
  VITEST_MATRIX_PEERS,
  evaluateVitestMatrix,
  nodeSatisfies,
} from "./vitest-peer-matrix.mjs";

function passingRows() {
  return VITEST_MATRIX_PEERS.map((peer) => ({
    peer: peer.id,
    status: "pass",
    required: true,
  }));
}

describe("Vitest peer matrix evaluation", () => {
  it("requires exactly one passing result per promised peer", () => {
    expect(evaluateVitestMatrix(passingRows()).ok).toBe(true);
  });

  it("fails when a required row fails", () => {
    const rows = passingRows();
    rows[0] = { ...rows[0], status: "fail" };
    expect(evaluateVitestMatrix(rows).ok).toBe(false);
  });

  it("fails when a required row disappears", () => {
    const rows = passingRows().filter((row) => row.peer !== "vitest-5.1.2");
    const result = evaluateVitestMatrix(rows);
    expect(result.ok).toBe(false);
    expect(result.failures.join("\n")).toContain("vitest-5.1.2");
  });

  it("does not treat a blocked required row as a pass", () => {
    const rows = passingRows();
    rows[4] = { ...rows[4], status: "blocked" };
    expect(evaluateVitestMatrix(rows).ok).toBe(false);
  });

  it("compares Node floors including patch versions", () => {
    expect(nodeSatisfies("22.12.0", "22.12.0")).toBe(true);
    expect(nodeSatisfies("22.12.0", "22.11.0")).toBe(false);
    expect(nodeSatisfies("20.0.0", "20.19.6")).toBe(true);
  });
});

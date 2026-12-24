import { describe, expect, it } from "vitest";

import {
  redact,
  valueContainsIban,
  valueContainsPrivateHomePath,
} from "../src/index.js";

const VALID_IBAN = "IT60X0542811101000000123456";
const SPACED_IBAN = "IT60 X054 2811 1010 0000 0123 456";

describe("value.iban and value.privateHomePath", () => {
  it("detects checksum-valid IBANs, including spaced groups", () => {
    expect(valueContainsIban(VALID_IBAN)).toBe(true);
    expect(valueContainsIban(`pay ${SPACED_IBAN} today`)).toBe(true);
    expect(valueContainsIban("IT00X0542811101000000123456")).toBe(false);
    expect(valueContainsIban("ORDER-2026-0000123456")).toBe(false);
    expect(valueContainsIban("550e8400-e29b-41d4-a716-446655440000")).toBe(false);
  });

  it("detects Windows and Unix private home paths without matching relative paths or URLs", () => {
    expect(valueContainsPrivateHomePath("C:\\Users\\ExampleQA\\test-docs\\sample.txt")).toBe(
      true,
    );
    expect(valueContainsPrivateHomePath("C:/Users/ExampleQA/test-docs/sample.txt")).toBe(true);
    expect(valueContainsPrivateHomePath("/Users/ExampleQA/test-docs/sample.txt")).toBe(true);
    expect(valueContainsPrivateHomePath("/home/ExampleQA/docs/note.txt")).toBe(true);
    expect(valueContainsPrivateHomePath("docs/implementation/ROADMAP.md")).toBe(false);
    expect(valueContainsPrivateHomePath("@agent-inspect/redact")).toBe(false);
    expect(valueContainsPrivateHomePath("https://example.com/home/page")).toBe(false);
    expect(valueContainsPrivateHomePath("2026-12-23")).toBe(false);
    expect(valueContainsPrivateHomePath("count=42")).toBe(false);
  });

  it("redacts nested keys, arrays, and error strings on share and keeps them on local", () => {
    const share = redact(
      {
        lookup: VALID_IBAN,
        paths: ["C:\\Users\\ExampleQA\\a.txt", "/Users/ExampleQA/b.txt"],
        error: { message: "failed at /home/ExampleQA/docs/note.txt" },
        nested: { beneficiaryIban: SPACED_IBAN },
        label: "PUBLIC-FIXTURE",
      },
      { profile: "share" },
    );
    expect(JSON.stringify(share.value)).not.toContain(VALID_IBAN);
    expect(JSON.stringify(share.value)).not.toContain("ExampleQA");
    expect(JSON.stringify(share.value)).not.toContain("X054");
    expect(share.value).toMatchObject({ label: "PUBLIC-FIXTURE" });

    const local = redact(
      {
        lookup: VALID_IBAN,
        sourcePath: "/Users/ExampleQA/b.txt",
      },
      { profile: "local" },
    );
    expect(local.value).toEqual({
      lookup: VALID_IBAN,
      sourcePath: "/Users/ExampleQA/b.txt",
    });
  });

  it("scans only a bounded prefix of oversized strings", () => {
    const prefix = `${"a".repeat(8_000)}${VALID_IBAN}`;
    expect(valueContainsIban(prefix)).toBe(false);
    expect(valueContainsIban(`${VALID_IBAN} ${"a".repeat(8_000)}`)).toBe(true);
    const started = Date.now();
    expect(valueContainsPrivateHomePath(`/Users/ExampleQA/${"b".repeat(20_000)}`)).toBe(true);
    expect(Date.now() - started).toBeLessThan(250);
  });
});

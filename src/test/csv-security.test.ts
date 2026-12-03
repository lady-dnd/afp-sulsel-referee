import { describe, expect, it } from "vitest";
import { escapeCsvCell } from "@/lib/csv";

describe("escapeCsvCell", () => {
  it("neutralizes spreadsheet formula prefixes", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe(`"'=SUM(A1:A2)"`);
    expect(escapeCsvCell("+1+1")).toBe(`"'+1+1"`);
    expect(escapeCsvCell("-1+1")).toBe(`"'-1+1"`);
    expect(escapeCsvCell("@HYPERLINK(1)")).toBe(`"'@HYPERLINK(1)"`);
    expect(escapeCsvCell("  =CMD|'/C calc'!A0")).toBe(`"'  =CMD|'/C calc'!A0"`);
  });

  it("preserves plain text, numbers, quotes, and dash placeholder", () => {
    expect(escapeCsvCell("Budi Santoso")).toBe(`"Budi Santoso"`);
    expect(escapeCsvCell(`Event "Final"`)).toBe(`"Event ""Final"""`);
    expect(escapeCsvCell("-")).toBe(`"-"`);
    expect(escapeCsvCell(null)).toBe(`"-"`);
    expect(escapeCsvCell(250000)).toBe("250000");
  });
});
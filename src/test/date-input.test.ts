import { describe, expect, it } from "vitest";
import { formatDateForInput, parseDisplayDate } from "@/lib/dateInput";

describe("localized date input values", () => {
  it("round-trips Indonesian day/month/year dates to ISO storage values", () => {
    expect(parseDisplayDate("31/12/2026")).toBe("2026-12-31");
    expect(formatDateForInput("2026-12-31")).toBe("31/12/2026");
  });

  it("accepts leap days and rejects impossible or unpadded dates", () => {
    expect(parseDisplayDate("29/02/2024")).toBe("2024-02-29");
    expect(parseDisplayDate("29/02/2025")).toBeNull();
    expect(parseDisplayDate("1/2/2025")).toBeNull();
  });

  it("rejects malformed ISO dates when formatting saved values", () => {
    expect(formatDateForInput("2026-02-30")).toBe("");
    expect(formatDateForInput("2026-2-03")).toBe("");
  });
});
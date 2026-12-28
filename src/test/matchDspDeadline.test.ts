import { describe, expect, it } from "vitest";
import { getDspSubmissionState } from "@/lib/matchDspDeadline";
import { getOnePagePrintScale } from "@/lib/matchPrintLayout";

describe("DSP submission deadline", () => {
  const kickoff = Date.parse("2026-12-29T10:00:00+08:00");
  const scheduledKickoff = "2026-12-29T10:00:00+08:00";

  it("allows direct submission earlier than 30 minutes before kickoff", () => {
    expect(getDspSubmissionState(scheduledKickoff, kickoff - 30 * 60_000 - 1, "scheduled")).toBe(
      "OPEN",
    );
  });

  it("requires approval at exactly T-30 and throughout the final half-hour", () => {
    expect(getDspSubmissionState(scheduledKickoff, kickoff - 30 * 60_000, "scheduled")).toBe(
      "APPROVAL_REQUIRED",
    );
    expect(getDspSubmissionState(scheduledKickoff, kickoff - 10 * 60_000, "scheduled")).toBe(
      "APPROVAL_REQUIRED",
    );
  });

  it("closes changes at kickoff, after kickoff, or for invalid schedule data", () => {
    expect(getDspSubmissionState(scheduledKickoff, kickoff, "scheduled")).toBe("CLOSED");
    expect(getDspSubmissionState(scheduledKickoff, kickoff + 1, "in_progress")).toBe("CLOSED");
    expect(getDspSubmissionState("invalid-date", kickoff, "scheduled")).toBe("CLOSED");
  });

  it("fits both page dimensions with one uniform scale", () => {
    expect(getOnePagePrintScale(800, 700, 900, 600)).toBeCloseTo(600 / 700);
    expect(getOnePagePrintScale(1200, 900, 900, 1000)).toBe(0.75);
    expect(getOnePagePrintScale(600, 500, 900, 700)).toBe(1);
    expect(getOnePagePrintScale(0, 500, 900, 700)).toBe(1);
  });
});

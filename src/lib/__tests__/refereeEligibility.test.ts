import { describe, expect, it } from "vitest";
import { getRefereeAssignmentWarnings } from "@/lib/eventPermissions";
import {
  getFitnessTestStatus,
  getLicenseExpiryStatus,
  getLicenseExpiryReminderStage,
} from "@/lib/refereeEligibility";

describe("referee license and fitness eligibility", () => {
  it("classifies license expiry around the 60-day boundary", () => {
    expect(
      getLicenseExpiryStatus({ expiry_date: "2027-01-28", is_active: true }, "2026-11-29"),
    ).toBe("expiring");
    expect(
      getLicenseExpiryStatus({ expiry_date: "2027-01-29", is_active: true }, "2026-11-29"),
    ).toBe("active");
    expect(
      getLicenseExpiryStatus({ expiry_date: "2027-01-28", is_active: true }, "2026-11-29"),
    ).toBe("expiring");
  });

  it("distinguishes expired, inactive, missing, and invalid license dates", () => {
    expect(
      getLicenseExpiryStatus({ expiry_date: "2026-11-28", is_active: true }, "2026-11-29"),
    ).toBe("expired");
    expect(
      getLicenseExpiryStatus({ expiry_date: "2026-11-28", is_active: false }, "2026-11-29"),
    ).toBe("expired");
    expect(
      getLicenseExpiryStatus({ expiry_date: "2027-12-01", is_active: false }, "2026-11-29"),
    ).toBe("inactive");
    expect(getLicenseExpiryStatus({ expiry_date: null, is_active: true }, "2026-11-29")).toBe(
      "unknown",
    );
    expect(
      getLicenseExpiryStatus({ expiry_date: "2026-02-30", is_active: true }, "2026-11-29"),
    ).toBe("unknown");
  });

  it("selects H-60 and H-30 reminder stages and recovers missed cron days", () => {
    expect(getLicenseExpiryReminderStage(60)).toBe(60);
    expect(getLicenseExpiryReminderStage(31)).toBe(60);
    expect(getLicenseExpiryReminderStage(30)).toBe(30);
    expect(getLicenseExpiryReminderStage(1)).toBe(30);
    expect(getLicenseExpiryReminderStage(0)).toBeNull();
    expect(getLicenseExpiryReminderStage(61)).toBeNull();
    expect(getLicenseExpiryReminderStage(-1)).toBeNull();
  });

  it("requires the latest physical-test result to be passed within the last calendar year", () => {
    expect(
      getFitnessTestStatus([{ test_date: "2025-11-29", status: "passed" }], "2026-11-29"),
    ).toBe("passed");
    expect(
      getFitnessTestStatus([{ test_date: "2025-11-28", status: "passed" }], "2026-11-29"),
    ).toBe("stale");
    expect(
      getFitnessTestStatus(
        [
          { test_date: "2026-04-01", status: "passed" },
          { test_date: "2026-10-01", status: "failed" },
        ],
        "2026-11-29",
      ),
    ).toBe("failed");
    expect(getFitnessTestStatus([], "2026-11-29")).toBe("missing");
  });

  it("warns about expired licenses and missing annual fitness clearance", () => {
    expect(
      getRefereeAssignmentWarnings(
        {
          licenses: [{ expiry_date: "2026-11-28", is_active: true }],
          fitnessTests: [],
        },
        "2026-11-29",
      ),
    ).toEqual(["Lisensi telah kedaluwarsa", "Belum lulus tes fisik dalam 12 bulan terakhir"]);
  });
});

import { describe, expect, it } from "vitest";
import { getRefereeAssignmentWarnings } from "@/lib/eventPermissions";
import {
  getFitnessTestStatus,
  getFitnessDaysRemaining,
  getOverallRefereeLicenseStatus,
} from "@/lib/refereeEligibility";

describe("referee license and fitness eligibility", () => {
  it("treats an active license as permanent and distinguishes inactive or unverified records", () => {
    expect(getOverallRefereeLicenseStatus([{ is_active: true }])).toBe("active");
    expect(getOverallRefereeLicenseStatus([{ is_active: false }])).toBe("inactive");
    expect(getOverallRefereeLicenseStatus([])).toBe("unverified");
  });

  it("classifies latest fitness results as passed, stale, failed, or missing", () => {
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
    expect(getFitnessDaysRemaining([{ test_date: "2025-11-29", status: "passed" }], "2026-11-29")).toBe(0);
    expect(getFitnessDaysRemaining([{ test_date: "2026-11-28", status: "passed" }], "2026-11-29")).toBe(364);
  });

  it("warns about inactive or unverified licenses and annual fitness results", () => {
    expect(
      getRefereeAssignmentWarnings(
        {
          licenses: [{ is_active: false }],
          fitnessTests: [],
        },
        "2026-11-29",
      ),
    ).toEqual(["Lisensi wasit nonaktif", "Belum memiliki catatan tes fisik tahunan"]);
    expect(
      getRefereeAssignmentWarnings({ licenses: [], fitnessTests: [] }, "2026-11-29"),
    ).toEqual(["Lisensi belum terverifikasi", "Belum memiliki catatan tes fisik tahunan"]);
    expect(
      getRefereeAssignmentWarnings(
        { licenses: [{ is_active: true }], fitnessTests: [{ test_date: "2026-11-01", status: "failed" }] },
        "2026-11-29",
      ),
    ).toEqual(["PERINGATAN KRITIS: Tes fisik terakhir tidak lulus"]);
    expect(
      getRefereeAssignmentWarnings(
        { licenses: [{ is_active: true }], fitnessTests: [{ test_date: "2025-11-28", status: "passed" }] },
        "2026-11-29",
      ),
    ).toEqual([
      "PERINGATAN: Masa berlaku tes fisik telah melebihi 1 tahun (wajib tes ulang)",
    ]);
  });
});

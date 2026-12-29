import { describe, expect, it } from "vitest";
import {
  canAddRegionalAdvisory,
  canApproveEvent,
  canRejectEvent,
  canReissueRecommendation,
  type EventPermissionTarget,
} from "@/lib/eventPermissions";
import { checkRecommendationDrift } from "@/lib/eventRecommendationDrift";
import { isEventRejectionReasonValid } from "@/lib/eventApprovalValidation";

const pendingEvent: EventPermissionTarget = {
  status: "DIAJUKAN",
  kabupaten_kota_id: "gowa",
  tournament_scope: "LOKAL_KABUPATEN",
};

describe("event approval authority", () => {
  it("requires a meaningful rejection reason in every review flow", () => {
    expect(isEventRejectionReasonValid(" jelas ")).toBe(true);
    expect(isEventRejectionReasonValid("1234")).toBe(false);
    expect(isEventRejectionReasonValid("   ")).toBe(false);
  });

  it("allows Admin Provinsi to approve and reject any event scope and region", () => {
    for (const tournament_scope of ["LOKAL_KABUPATEN", "LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"] as const) {
      const event = { ...pendingEvent, kabupaten_kota_id: "makassar", tournament_scope };
      expect(canApproveEvent("admin_provinsi", null, event)).toBe(true);
      expect(canRejectEvent("admin_provinsi", null, event)).toBe(true);
    }
  });

  it("allows Admin AFK to approve and reject only local events in their region", () => {
    expect(canApproveEvent("admin_kab_kota", "gowa", pendingEvent)).toBe(true);
    expect(canRejectEvent("admin_kab_kota", "gowa", pendingEvent)).toBe(true);
    expect(canApproveEvent("admin_kab_kota", "makassar", pendingEvent)).toBe(false);
    expect(canRejectEvent("admin_kab_kota", "makassar", pendingEvent)).toBe(false);
  });

  it("denies AFK approval and rejection for non-local scopes", () => {
    for (const tournament_scope of ["LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"] as const) {
      const event = { ...pendingEvent, tournament_scope };
      expect(canApproveEvent("admin_kab_kota", "gowa", event)).toBe(false);
      expect(canRejectEvent("admin_kab_kota", "gowa", event)).toBe(false);
      expect(canAddRegionalAdvisory("admin_kab_kota", "gowa", event)).toBe(true);
    }
  });

  it("requires a pending event and limits recommendation reissue to Admin Provinsi", () => {
    expect(canApproveEvent("admin_provinsi", null, { ...pendingEvent, status: "DISETUJUI" })).toBe(false);
    expect(canReissueRecommendation("admin_provinsi")).toBe(true);
    expect(canReissueRecommendation("admin_kab_kota")).toBe(false);
    expect(canReissueRecommendation(null)).toBe(false);
  });
});

describe("recommendation drift", () => {
  const currentEvent = {
    name: "Turnamen Baru",
    start_date: "2026-12-10",
    end_date: "2026-12-12",
    location: "GOR Makassar",
  };

  it.each([
    ["startDate", "2026-12-09"],
    ["endDate", "2026-12-11"],
    ["location", "GOR Gowa"],
    ["eventName", "Turnamen Lama"],
  ])("detects a changed %s", (field, oldValue) => {
    const result = checkRecommendationDrift(currentEvent, { [field]: oldValue });
    expect(result.isDrifted).toBe(true);
    expect(result.reasons).toHaveLength(1);
  });

  it("does not report drift when snapshot metadata is missing", () => {
    expect(checkRecommendationDrift(currentEvent, null)).toEqual({ isDrifted: false, reasons: [] });
  });

  it("reads the snake_case metadata used by issued recommendation documents", () => {
    const result = checkRecommendationDrift(currentEvent, {
      name: "Turnamen Lama",
      start_date: "2026-12-09",
      end_date: "2026-12-11",
    });
    expect(result.isDrifted).toBe(true);
    expect(result.reasons).toHaveLength(3);
  });
});
import { describe, expect, it } from "vitest";
import {
  canAccessAssignRefereesForEvent,
  canApproveEvent,
  canAssignRefereesToEvent,
  canEditEvent,
  canManageTournamentOperations,
  getInitialEventStatusForRole,
  isEventOrganizer,
} from "../eventPermissions";

const MAKASSAR = "kab-makassar";
const GOWA = "kab-gowa";

describe("eventPermissions", () => {
  it("allows Admin Provinsi to approve and assign referees across all kabupaten", () => {
    const pendingGowa = { status: "DIAJUKAN", kabupaten_kota_id: GOWA, created_by: "panitia-1" };
    const approvedGowa = { status: "DISETUJUI", kabupaten_kota_id: GOWA, created_by: "panitia-1" };

    expect(canApproveEvent("admin_provinsi", MAKASSAR, pendingGowa)).toBe(true);
    expect(canAssignRefereesToEvent("admin_provinsi", MAKASSAR, approvedGowa)).toBe(true);
    expect(canAccessAssignRefereesForEvent("admin_provinsi", null, approvedGowa)).toBe(true);
    expect(getInitialEventStatusForRole("admin_provinsi")).toBe("DISETUJUI");
  });

  it("allows Super Admin to access assignment operations globally", () => {
    const approvedGowa = { status: "DISETUJUI", kabupaten_kota_id: GOWA, created_by: "panitia-1" };
    expect(canAccessAssignRefereesForEvent("super_admin", null, approvedGowa)).toBe(true);
  });

  it("restricts Admin Kab/Kota approval and referee assignment strictly to their own kabupaten", () => {
    const pendingMakassar = { status: "DIAJUKAN", kabupaten_kota_id: MAKASSAR, created_by: "panitia-1" };
    const pendingGowa = { status: "DIAJUKAN", kabupaten_kota_id: GOWA, created_by: "panitia-2" };
    const approvedMakassar = { status: "DISETUJUI", kabupaten_kota_id: MAKASSAR, created_by: "panitia-1" };
    const approvedGowa = { status: "DISETUJUI", kabupaten_kota_id: GOWA, created_by: "panitia-2" };

    expect(canApproveEvent("admin_kab_kota", MAKASSAR, pendingMakassar)).toBe(true);
    expect(canApproveEvent("admin_kab_kota", MAKASSAR, pendingGowa)).toBe(false);

    expect(canAssignRefereesToEvent("admin_kab_kota", MAKASSAR, approvedMakassar)).toBe(true);
    expect(canAssignRefereesToEvent("admin_kab_kota", MAKASSAR, approvedGowa)).toBe(false);
    expect(canAccessAssignRefereesForEvent("admin_kab_kota", MAKASSAR, approvedGowa)).toBe(false);
    expect(getInitialEventStatusForRole("admin_kab_kota")).toBe("DIAJUKAN");
  });

  it("allows province and super admins for every tournament scope", () => {
    const scopes = ["LOKAL_KABUPATEN", "LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"] as const;
    for (const tournament_scope of scopes) {
      const event = { status: "DISETUJUI", kabupaten_kota_id: GOWA, tournament_scope };
      expect(canAccessAssignRefereesForEvent("admin_provinsi", MAKASSAR, event)).toBe(true);
      expect(canAssignRefereesToEvent("admin_provinsi", MAKASSAR, event)).toBe(true);
      expect(canAccessAssignRefereesForEvent("super_admin", MAKASSAR, event)).toBe(true);
      expect(canAssignRefereesToEvent("super_admin", MAKASSAR, event)).toBe(true);
    }
  });

  it("restricts Kabupaten/Kota admins to local events in their own region", () => {
    const local = { status: "DISETUJUI", kabupaten_kota_id: MAKASSAR, tournament_scope: "LOKAL_KABUPATEN" as const };
    expect(canAccessAssignRefereesForEvent("admin_kab_kota", MAKASSAR, local)).toBe(true);
    expect(canAssignRefereesToEvent("admin_kab_kota", MAKASSAR, local)).toBe(true);

    for (const tournament_scope of ["LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"] as const) {
      const event = { status: "DISETUJUI", kabupaten_kota_id: MAKASSAR, tournament_scope };
      expect(canAccessAssignRefereesForEvent("admin_kab_kota", MAKASSAR, event)).toBe(false);
      expect(canAssignRefereesToEvent("admin_kab_kota", MAKASSAR, event)).toBe(false);
    }

    expect(canAccessAssignRefereesForEvent("admin_kab_kota", GOWA, local)).toBe(false);
  });

  it("identifies event organizers and separates tournament operations from admin referee authority", () => {
    const approved = { status: "DISETUJUI", organizer_user_id: "panitia-1", created_by: "creator-1" };

    expect(isEventOrganizer("panitia", "panitia-1", approved)).toBe(true);
    expect(isEventOrganizer("panitia", "panitia-2", approved)).toBe(false);
    expect(isEventOrganizer("admin_provinsi", "admin-1", approved)).toBe(false);
    expect(canManageTournamentOperations("panitia", "panitia-1", approved)).toBe(true);
    expect(canManageTournamentOperations("admin_kab_kota", "admin-1", approved)).toBe(false);
    expect(canManageTournamentOperations("panitia", "panitia-1", { ...approved, status: "DIAJUKAN" })).toBe(false);
  });

  it("prevents Panitia from approving events or assigning referees, and limits edits to own pending events", () => {
    const ownPending = { status: "DIAJUKAN", kabupaten_kota_id: MAKASSAR, created_by: "panitia-1" };
    const ownApproved = { status: "DISETUJUI", kabupaten_kota_id: MAKASSAR, created_by: "panitia-1" };
    const otherPending = { status: "DIAJUKAN", kabupaten_kota_id: MAKASSAR, created_by: "panitia-2" };

    expect(canApproveEvent("panitia", MAKASSAR, ownPending)).toBe(false);
    expect(canAssignRefereesToEvent("panitia", MAKASSAR, ownApproved)).toBe(false);
    expect(canAccessAssignRefereesForEvent("panitia", MAKASSAR, ownApproved)).toBe(false);

    expect(canEditEvent("panitia", "panitia-1", MAKASSAR, ownPending)).toBe(true);
    expect(canEditEvent("panitia", "panitia-1", MAKASSAR, ownApproved)).toBe(false);
    expect(canEditEvent("panitia", "panitia-1", MAKASSAR, otherPending)).toBe(false);
    expect(getInitialEventStatusForRole("panitia")).toBe("DIAJUKAN");
  });
});
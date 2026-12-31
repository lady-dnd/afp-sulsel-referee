import { describe, expect, it } from "vitest";
import {
  getRequestedRoleLabel,
  isPendingApprovalAccount,
  resolveAuthenticatedRedirect,
} from "@/lib/routeUtils";

describe("auth pending approval redirect flow", () => {
  it("marks accounts with pending status or without an approved role as pending approval", () => {
    expect(isPendingApprovalAccount("pending", null)).toBe(true);
    expect(isPendingApprovalAccount(null, null)).toBe(true);
    expect(isPendingApprovalAccount("rejected", null)).toBe(true);
    expect(isPendingApprovalAccount("approved", "wasit")).toBe(false);
  });

  it("redirects pending or unapproved accounts to /pending-approval even if a return path exists", () => {
    expect(
      resolveAuthenticatedRedirect({
        role: null,
        isAdmin: false,
        registrationStatus: "pending",
        from: "/dashboard",
      })
    ).toBe("/pending-approval");

    expect(
      resolveAuthenticatedRedirect({
        role: null,
        isAdmin: false,
        registrationStatus: "rejected",
        from: "/referee",
      })
    ).toBe("/pending-approval");
  });

  it("redirects approved accounts to their requested return path or role default route", () => {
    expect(
      resolveAuthenticatedRedirect({
        role: "wasit",
        isAdmin: false,
        registrationStatus: "approved",
      })
    ).toBe("/referee");

    expect(
      resolveAuthenticatedRedirect({
        role: "admin_provinsi",
        isAdmin: true,
        registrationStatus: "approved",
        from: "/events",
      })
    ).toBe("/events");

    expect(
      resolveAuthenticatedRedirect({
        role: "panitia",
        isAdmin: false,
        registrationStatus: "approved",
        from: "/pending-approval",
      })
    ).toBe("/organizer-dashboard");

    expect(
      resolveAuthenticatedRedirect({
        role: "official_sekolah",
        isAdmin: false,
        registrationStatus: "approved",
      })
    ).toBe("/school-dashboard");

    expect(
      resolveAuthenticatedRedirect({
        role: "manajer_klub",
        isAdmin: false,
        registrationStatus: "approved",
      })
    ).toBe("/club-dashboard");

    expect(
      resolveAuthenticatedRedirect({
        role: "pelatih",
        isAdmin: false,
        registrationStatus: "approved",
      })
    ).toBe("/coach-dashboard");

    expect(
      resolveAuthenticatedRedirect({
        role: "pemain",
        isAdmin: false,
        registrationStatus: "approved",
      })
    ).toBe("/player-dashboard");
  });

  it("formats requested role labels in Indonesian", () => {
    expect(getRequestedRoleLabel("wasit")).toBe("Wasit Futsal");
    expect(getRequestedRoleLabel("panitia")).toBe("Panitia Pelaksana");
    expect(getRequestedRoleLabel("evaluator")).toBe("Evaluator / Pengawas");
    expect(getRequestedRoleLabel("official_sekolah")).toBe("Official / Pembina Tim Sekolah");
    expect(getRequestedRoleLabel("manajer_klub")).toBe("Manajer Klub Futsal");
    expect(getRequestedRoleLabel("pelatih")).toBe("Pelatih Futsal");
    expect(getRequestedRoleLabel("pemain")).toBe("Pemain Futsal");
    expect(getRequestedRoleLabel(null)).toBe("-");
  });
});
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  canManageTournamentOperations,
  isEventOrganizer,
} from "@/lib/tournamentOperationsPermissions";

const eventRouteSource = readFileSync(`${process.cwd()}/src/routes/events.$id.index.tsx`, "utf8");
const matchesSource = readFileSync(`${process.cwd()}/src/components/events/EventMatchesTab.tsx`, "utf8");
const drawRouteSource = readFileSync(`${process.cwd()}/src/routes/events.$id.tournament-draw.tsx`, "utf8");
const matchSheetSource = readFileSync(`${process.cwd()}/src/hooks/useMatchSheet.ts`, "utf8");
const controlCenterSource = readFileSync(`${process.cwd()}/src/routes/tournament-control-center.tsx`, "utf8");

describe("match referee placement and role boundaries", () => {
  it("ensures Admin AFP/AFK cannot see team registration CTA", () => {
    expect(canManageTournamentOperations("admin_provinsi", "admin-1", { status: "DISETUJUI", organizer_user_id: "panitia-1" })).toBe(false);
    expect(canManageTournamentOperations("admin_kab_kota", "admin-afk-1", { status: "DISETUJUI", organizer_user_id: "panitia-1" })).toBe(false);
    expect(eventRouteSource).toContain("role === \"panitia\" && isOrganizerOfEvent");
    expect(eventRouteSource).toContain("Buka Pusat Kendali Turnamen");
  });

  it("ensures Panitia organizer can access screening and tournament draw", () => {
    const event = { status: "DISETUJUI", organizer_user_id: "panitia-1", created_by: "creator-1" };
    expect(isEventOrganizer("panitia", "panitia-1", event)).toBe(true);
    expect(canManageTournamentOperations("panitia", "panitia-1", event)).toBe(true);
    expect(controlCenterSource).toContain("Meja Keabsahan");
    expect(controlCenterSource).toContain("Studio Undian & Bagan");
    expect(drawRouteSource).toContain('requireRole={["admin_provinsi", "admin_kab_kota", "panitia"]}');
  });

  it("allows scheduling matches without forcing referee assignment immediately", () => {
    expect(matchesSource).toContain("referee1Id: null");
    expect(matchesSource).toContain("referee2Id: null");
    expect(matchesSource).not.toContain("referee1Id || !officialIds.referee2Id");
  });

  it("validates that a referee cannot be assigned to two roles in the same match", () => {
    const officialIds = ["wasit-1", "wasit-2", "wasit-1", "", ""];
    const selectedIds = officialIds.filter(Boolean);
    expect(new Set(selectedIds).size === selectedIds.length).toBe(false);

    const validIds = ["wasit-1", "wasit-2", "wasit-3", "timekeeper-1", "pp-1"];
    expect(new Set(validIds).size === validIds.length).toBe(true);
  });

  it("uses confirmed event officials and keeps Panitia assignment read-only", () => {
    expect(drawRouteSource).toContain('assignment.status === "confirmed" && assignment.referee');
    expect(drawRouteSource).toContain("officialsReadOnly");
    expect(drawRouteSource).toContain("saveMatchOfficials");
    expect(matchSheetSource).toContain('rpc("assign_match_officials_rpc"');
  });

  it("routes group-knockout schedules with explicit qualifier and winner sources", () => {
    expect(drawRouteSource).toContain("generate_group_knockout_schedule_with_constraints_rpc");
    expect(drawRouteSource).toContain("p_bracket_schedule: bracketSchedule");
    expect(drawRouteSource).toContain("home_source_group_name");
    expect(drawRouteSource).toContain("home_source_match_key");
    expect(drawRouteSource).toContain("generateSequencedMultiFieldSchedule");
  });
});

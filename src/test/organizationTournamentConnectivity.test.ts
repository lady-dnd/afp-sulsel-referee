import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dashboard = readFileSync(
  `${process.cwd()}/src/components/organization/OrganizationManagerDashboard.tsx`,
  "utf8",
);

describe("organization tournament connectivity contract", () => {
  it("offers eligible, local, and cross-region event scopes", () => {
    expect(dashboard).toContain('useState<"eligible" | "local" | "cross_region">("eligible")');
    expect(dashboard).toContain('value="eligible"');
    expect(dashboard).toContain("Semua kompetisi terbuka untuk organisasi saya");
    expect(dashboard).toContain("Kompetisi untuk Sekolah Saya");
    expect(dashboard).toContain("Kompetisi untuk Klub Saya");
    expect(dashboard).toContain('value="local"');
    expect(dashboard).toContain('value="cross_region"');
  });

  it("filters events by school eligibility and approved cross-region scopes", () => {
    expect(dashboard).toContain("tournamentScope === \"local\"");
    expect(dashboard).toContain("tournamentScope === \"cross_region\"");
    expect(dashboard).toContain("LINTAS_WILAYAH",);
    expect(dashboard).toContain("PROVINSI");
    expect(dashboard).toContain("useOrganizationCompetitions");
  });

  it("shows approved event dates, venue, AFK region, and protected team registration", () => {
    expect(dashboard).toContain("event.start_date ?? event.date");
    expect(dashboard).toContain("event.end_date");
    expect(dashboard).toContain("event.kabupaten_kota_name");
    expect(dashboard).toContain("event.location");
    expect(dashboard).toContain("registrationBlocked");
    expect(dashboard).toContain("/register-team");
    expect(dashboard).toContain("Aktif setelah entitas terverifikasi.");
  });

  it("renders team screening details and quick links to draw, standings, and event", () => {
    expect(dashboard).toContain("team.category_name");
    expect(dashboard).toContain("team.roster_count");
    expect(dashboard).toContain('team.is_approved ? "Disetujui" : team.team_status');
    expect(dashboard).toContain("team.screening_notes");
    expect(dashboard).toContain("/standings");
    expect(dashboard).toContain("navigate(`/events/${team.event_id}/team/${team.team_id}`)");
    expect(dashboard).not.toContain("/tournament-draw");
  });
});

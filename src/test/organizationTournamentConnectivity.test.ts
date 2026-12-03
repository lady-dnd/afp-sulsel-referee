import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dashboard = readFileSync(
  `${process.cwd()}/src/components/organization/OrganizationManagerDashboard.tsx`,
  "utf8",
);

describe("organization tournament connectivity contract", () => {
  it("offers local and province-wide event scopes", () => {
    expect(dashboard).toMatch(/useState<"local" \| "all">\("local"\)/);
    expect(dashboard).toContain('value="local"');
    expect(dashboard).toContain('Wilayah {entity.region_name || "Lokal"}');
    expect(dashboard).toContain('value="all"');
    expect(dashboard).toContain("Seluruh Sulawesi Selatan (Level Provinsi)");
  });

  it("removes the region constraint when province-wide scope is selected", () => {
    expect(dashboard).toMatch(
      /tournamentScope === "local" \? \(entity\?\.kabupaten_kota_id \?\? kabupatenKotaId\) : undefined/,
    );
    expect(dashboard).toContain("kabupatenKotaId: targetRegionId");
    expect(dashboard).toContain('status: "DISETUJUI"');
  });

  it("shows approved event dates, venue, AFK region, and protected team registration", () => {
    expect(dashboard).toContain("event.start_date ?? event.date");
    expect(dashboard).toContain("event.end_date");
    expect(dashboard).toContain("event.kabupaten_kota?.name");
    expect(dashboard).toContain("event.location");
    expect(dashboard).toContain("disabled={!entity.is_verified}");
    expect(dashboard).toContain("/register-team");
    expect(dashboard).toContain("Pendaftaran tim aktif setelah entitas terverifikasi.");
  });

  it("renders team screening details and quick links to draw, standings, and event", () => {
    expect(dashboard).toContain("team.category_name");
    expect(dashboard).toContain("team.roster_count");
    expect(dashboard).toContain('team.is_approved ? "Disetujui" : team.team_status');
    expect(dashboard).toContain("team.screening_notes");
    expect(dashboard).toContain("/tournament-draw");
    expect(dashboard).toContain("/standings");
    expect(dashboard).toContain("navigate(`/events/${team.event_id}`)");
  });
});

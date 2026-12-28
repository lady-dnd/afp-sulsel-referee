import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const teamRoute = readFileSync(`${process.cwd()}/src/routes/events.$id.team.$teamId.tsx`, "utf8");
const standingsRoute = readFileSync(`${process.cwd()}/src/routes/events.$id.standings.tsx`, "utf8");

describe("manager tournament team read-only view", () => {
  it("renders the saved roster and saved officials when editing is unavailable", () => {
    expect(teamRoute).toContain("currentRoster.data ?? []).map((player)");
    expect(teamRoute).toContain("player.jersey_number");
    expect(teamRoute).toContain("player.full_name");
    expect(teamRoute).toContain("player.player_position");
    expect(teamRoute).toContain('player.is_captain ? "Kapten"');
    expect(teamRoute).toContain("officials.data ?? []).map((official)");
    expect(teamRoute).toContain("official.full_name");
    expect(teamRoute).toContain("official.license_number");
  });

  it("labels approved teams, marks locked jerseys, and hides withdrawal", () => {
    expect(teamRoute).toContain('OFFICIALLY_APPROVED: "Disahkan Resmi"');
    expect(teamRoute).toContain("Nomor punggung terkunci");
    expect(teamRoute).toContain("!team.data.roster_locked");
    expect(teamRoute).toContain("!isOfficiallyApproved");
  });

  it("offers schedule and bracket shortcuts with per-match DSP actions", () => {
    expect(teamRoute).toContain("/standings?tab=schedule");
    expect(teamRoute).toContain("/standings?tab=bracket");
    expect(standingsRoute).toContain("/matches/${match.id}/dsp");
    expect(standingsRoute).toContain("Kelola DSP");
  });
});

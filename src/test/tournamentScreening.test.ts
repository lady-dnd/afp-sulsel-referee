import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getRosterPlayerScreeningStatus,
  validateTeamRosterQuota,
  type ScreeningCategory,
  type ScreeningPlayer,
  type ScreeningRosterRow,
  type ScreeningTeam,
} from "@/lib/tournamentScreening";

const root = process.cwd();
const migration = readFileSync(
  `${root}/database/migrations/0024_tournament_entry_and_screening.sql`,
  "utf8",
);

const smaCategory: ScreeningCategory = {
  categoryType: "SEKOLAH_SMA",
  minBirthDate: null,
  maxBirthDate: "2007-12-31",
  minPlayers: 10,
  maxPlayers: 14,
};

const team: ScreeningTeam = {
  id: "team-a",
  eventId: "event-1",
  schoolId: "school-1",
  clubId: null,
  afkRegencyId: null,
  status: "SUBMITTED",
};

function verifiedPlayer(overrides: Partial<ScreeningPlayer> = {}): ScreeningPlayer {
  return {
    id: "player-x",
    birthDate: "2008-05-01",
    verificationStatus: "verified",
    schoolId: "school-1",
    clubId: null,
    ...overrides,
  };
}

describe("tournament entry and automated screening", () => {
  it("rejects a player born in 2005 on an SMA U-18 cut-off", () => {
    expect(getRosterPlayerScreeningStatus(
      smaCategory,
      team,
      verifiedPlayer({ birthDate: "2005-05-01" }),
      [],
      [team],
    )).toBe("AGE_INVALID");
  });

  it("detects dual representation for the same player at another team in the event", () => {
    const teamB: ScreeningTeam = { ...team, id: "team-b", schoolId: "school-8" };
    const rosterRows: ScreeningRosterRow[] = [{ teamId: "team-a", playerId: "player-x" }];
    expect(getRosterPlayerScreeningStatus(
      smaCategory,
      teamB,
      verifiedPlayer({ schoolId: "school-8" }),
      rosterRows,
      [team, teamB],
    )).toBe("DUAL_REPRESENTATION");
  });

  it("rejects cross-school affiliation for a school category", () => {
    expect(getRosterPlayerScreeningStatus(
      smaCategory,
      team,
      verifiedPlayer({ schoolId: "school-8" }),
      [],
      [team],
    )).toBe("AFFILIATION_INVALID");
  });

  it("rejects a roster below the minimum quota", () => {
    const summary = validateTeamRosterQuota(
      smaCategory,
      ["ELIGIBLE", "ELIGIBLE", "ELIGIBLE", "ELIGIBLE", "ELIGIBLE",
        "ELIGIBLE", "ELIGIBLE", "ELIGIBLE", "ELIGIBLE"],
    );
    expect(summary.totalPlayers).toBe(9);
    expect(summary.teamStatus).toBe("NEEDS_REVISION");
  });

  it("contains the required screening RPC and strict player identity columns", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.validate_team_roster_screening(p_team_id uuid)");
    expect(migration).toContain("player_row.verification_status");
    expect(migration).toContain("player_row.date_of_birth");
    expect(migration).toContain("DUAL_REPRESENTATION");
    expect(migration).toContain("SCREENING_PASSED");
  });
});

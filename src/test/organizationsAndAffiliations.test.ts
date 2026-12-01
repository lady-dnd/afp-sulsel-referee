import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getRosterPlayerScreeningStatus,
  type ScreeningCategory,
  type ScreeningPlayer,
  type ScreeningTeam,
} from "@/lib/tournamentScreening";

const root = process.cwd();
const migration = readFileSync(
  `${root}/database/migrations/0029_schools_clubs_and_affiliation_portal.sql`,
  "utf8",
);

function isValidNpsn(value: string): boolean {
  return /^\d{8}$/.test(value);
}

function isValidClubCode(value: string): boolean {
  return /^[A-Z0-9][A-Z0-9-]{2,49}$/.test(value);
}

describe("organization and affiliation contracts", () => {
  it("validates the 8-digit NPSN format", () => {
    expect(isValidNpsn("12345678")).toBe(true);
    expect(isValidNpsn("1234567")).toBe(false);
    expect(isValidNpsn("ABCDEFGH")).toBe(false);
  });

  it("validates the club code format", () => {
    expect(isValidClubCode("AFP-U15")).toBe(true);
    expect(isValidClubCode("ab")).toBe(false);
    expect(isValidClubCode("AFP CLUB")).toBe(false);
  });

  it("requires a partial unique index for one active club affiliation", () => {
    expect(migration).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_player_single_active_club");
    expect(migration).toContain("ON public.player_club_affiliations (player_id)");
    expect(migration).toContain("WHERE is_active = true");
  });

  it("contains RLS select, insert, and update contracts for organizations", () => {
    expect(migration).toMatch(/CREATE POLICY "Verified organizations are public"\s+ON public\.schools FOR SELECT/);
    expect(migration).toMatch(/CREATE POLICY "Authenticated users register unverified schools"\s+ON public\.schools FOR INSERT/);
    expect(migration).toMatch(/CREATE POLICY "School owners update profiles"\s+ON public\.schools FOR UPDATE/);
    expect(migration).toMatch(/CREATE POLICY "Verified organizations are public"\s+ON public\.clubs FOR SELECT/);
    expect(migration).toMatch(/CREATE POLICY "Authenticated users register unverified clubs"\s+ON public\.clubs FOR INSERT/);
    expect(migration).toMatch(/CREATE POLICY "Club owners update profiles"\s+ON public\.clubs FOR UPDATE/);
  });

  it("contains public and manager RLS contracts for club affiliations", () => {
    expect(migration).toMatch(/CREATE POLICY "Public read active verified affiliations"\s+ON public\.player_club_affiliations FOR SELECT/);
    expect(migration).toMatch(/CREATE POLICY "Managers and admins affiliate players"\s+ON public\.player_club_affiliations FOR ALL/);
  });

  it("marks a matching school affiliation eligible for school screening", () => {
    const category: ScreeningCategory = {
      categoryType: "SEKOLAH_SMA",
      minBirthDate: null,
      maxBirthDate: "2007-12-31",
      minPlayers: 10,
      maxPlayers: 14,
    };
    const team: ScreeningTeam = {
      id: "team-a",
      eventId: "event-a",
      schoolId: "school-a",
      clubId: null,
      afkRegencyId: null,
      status: "SUBMITTED",
    };
    const player: ScreeningPlayer = {
      id: "player-a",
      birthDate: "2008-05-01",
      verificationStatus: "verified",
      schoolId: "school-a",
      clubId: null,
    };

    expect(getRosterPlayerScreeningStatus(category, team, player, [], [team])).toBe("ELIGIBLE");
  });

  it("rejects mismatched school affiliation", () => {
    const category: ScreeningCategory = {
      categoryType: "SEKOLAH_SMP",
      minBirthDate: null,
      maxBirthDate: null,
      minPlayers: 10,
      maxPlayers: 14,
    };
    const team: ScreeningTeam = { id: "team-a", eventId: "event-a", schoolId: "school-a", clubId: null, afkRegencyId: null, status: "SUBMITTED" };
    const player: ScreeningPlayer = { id: "player-a", birthDate: "2012-05-01", verificationStatus: "verified", schoolId: "school-b", clubId: null };

    expect(getRosterPlayerScreeningStatus(category, team, player, [], [team])).toBe("AFFILIATION_INVALID");
  });
});

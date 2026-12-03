import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  hasUniqueRequiredOfficials,
  isPlayerWithinBirthCutoff,
  toTournamentEntryRpcArgs,
  validateFutsalRoster,
  type RegistrationOfficial,
  type RegistrationRosterEntry,
  type TournamentEntryPayload,
} from "@/lib/tournamentRegistration";

const root = process.cwd();
const migration = readFileSync(
  `${root}/database/migrations/0039_atomic_team_registration_and_officials.sql`,
  "utf8",
);

function validRoster(): RegistrationRosterEntry[] {
  return Array.from({ length: 10 }, (_unused, index) => ({
    playerId: `player-${index + 1}`,
    jerseyNumber: index + 1,
    position: index < 2 ? "GK" : "FLANK",
    isCaptain: index === 2,
  }));
}

const requiredOfficials: RegistrationOfficial[] = [
  {
    role: "HEAD_COACH",
    fullName: "Pelatih Utama",
    phone: "08123456789",
    idCardNumber: "7371000000000001",
    licenseType: "FFI Level 1 Nasional",
    licenseNumber: "FFI-001",
  },
  { role: "TEAM_MANAGER", fullName: "Manajer Tim", phone: "08123456780" },
];

describe("tournament registration wizard", () => {
  it("enforces roster quota, two goalkeepers, jersey range, and one captain", () => {
    expect(validateFutsalRoster(validRoster(), 10, 14).errors).toEqual([]);
    expect(validateFutsalRoster(validRoster().slice(1), 8, 18).errors).toContain("Jumlah pemain harus 10-14.");
    const overQuota = [...validRoster(), ...Array.from({ length: 5 }, (_unused, index) => ({
      playerId: `extra-${index}`,
      jerseyNumber: index + 20,
      position: "FLANK" as const,
      isCaptain: false,
    }))];
    expect(validateFutsalRoster(overQuota, 8, 18).errors).toContain("Jumlah pemain harus 10-14.");

    const oneGoalkeeper = validRoster().map((player, index) => ({
      ...player,
      position: index === 0 ? "GK" as const : "FLANK" as const,
    }));
    expect(validateFutsalRoster(oneGoalkeeper, 10, 14).errors).toContain("Minimal harus ada 2 penjaga gawang.");

    const invalidNumbers = validRoster().map((player, index) => ({
      ...player,
      jerseyNumber: index === 0 ? 100 : index + 1,
      isCaptain: false,
    }));
    expect(validateFutsalRoster(invalidNumbers, 10, 14).errors).toContain("Nomor punggung harus antara 1 sampai 99.");
    expect(validateFutsalRoster(invalidNumbers, 10, 14).errors).toContain("Pilih tepat satu kapten.");
  });

  it("rejects duplicate jersey numbers", () => {
    const roster = validRoster();
    roster[1] = { ...roster[1], jerseyNumber: roster[0].jerseyNumber };
    expect(validateFutsalRoster(roster, 10, 14).errors).toContain("Nomor punggung tidak boleh duplikat.");
  });

  it.each([
    ["U-12", "2014-06-15", "2013-01-01", "2014-12-31", true],
    ["U-12", "2012-12-31", "2013-01-01", "2014-12-31", false],
    ["U-15", "2011-06-15", "2010-01-01", "2011-12-31", true],
    ["U-15", "2012-01-01", "2010-01-01", "2011-12-31", false],
    ["U-18", "2008-06-15", "2007-01-01", "2008-12-31", true],
    ["U-18", "2006-12-31", "2007-01-01", "2008-12-31", false],
  ])("checks the %s birth-date cutoff", (_category, birthDate, minBirthDate, maxBirthDate, expected) => {
    expect(isPlayerWithinBirthCutoff(birthDate, minBirthDate, maxBirthDate)).toBe(expected);
  });

  it("maps the complete team, roster, and official payload to one RPC call shape", () => {
    const payload: TournamentEntryPayload = {
      eventId: "event-1",
      categoryId: "category-1",
      schoolId: "school-1",
      clubId: null,
      afkRegencyId: null,
      teamName: "AFP Junior",
      managerName: "Manajer Tim",
      managerPhone: "08123456780",
      officialColorPrimary: "Merah",
      officialColorSecondary: "Putih",
      roster: [validRoster()[0]],
      officials: requiredOfficials,
    };

    expect(toTournamentEntryRpcArgs(payload)).toEqual({
      p_event_id: "event-1",
      p_category_id: "category-1",
      p_school_id: "school-1",
      p_club_id: null,
      p_afk_regency_id: null,
      p_team_name: "AFP Junior",
      p_manager_name: "Manajer Tim",
      p_manager_phone: "08123456780",
      p_official_color_primary: "Merah",
      p_official_color_secondary: "Putih",
      p_cross_region_permit_url: null,
      p_roster: [{ player_id: "player-1", jersey_number: 1, position: "GK", is_captain: false }],
      p_officials: [
        { role: "HEAD_COACH", full_name: "Pelatih Utama", phone: "08123456789", id_card_number: "7371000000000001", license_type: "FFI Level 1 Nasional", license_number: "FFI-001" },
        { role: "TEAM_MANAGER", full_name: "Manajer Tim", phone: "08123456780", id_card_number: null, license_type: null, license_number: null },
      ],
    });
  });

  it("requires exactly one head coach and team manager", () => {
    expect(hasUniqueRequiredOfficials(requiredOfficials)).toBe(true);
    expect(hasUniqueRequiredOfficials([...requiredOfficials, requiredOfficials[0]])).toBe(false);
    expect(hasUniqueRequiredOfficials(requiredOfficials.slice(0, 1))).toBe(false);
  });

  it("declares the serialized category lock and secure atomic RPC contract", () => {
    expect(migration).toContain("FOR UPDATE;");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = ''");
    expect(migration).toContain("public.event_team_officials");
    expect(migration).toContain("public.validate_team_roster_screening(v_team_id)");
    expect(migration).not.toContain("public.regencies");
    expect(migration).not.toContain("pg_catalog.extract");
  });
});
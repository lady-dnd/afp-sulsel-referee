export type FutsalPosition = "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
export type TournamentOfficialRole = "HEAD_COACH" | "ASSISTANT_COACH" | "TEAM_MANAGER" | "MEDIC" | "KITMAN";
export const coachLicenseLevels = [
  {
    value: "Level 1 Nasional",
    scope: "Sekolah, akademi, & klub amatir",
    prerequisite: "Umum / Rekomendasi klub/akademi",
  },
  {
    value: "AFC Futsal Level 1",
    scope: "Akademi lanjutan & asisten pelatih liga pro",
    prerequisite: "Memiliki Lisensi Level 1 Nasional",
  },
  {
    value: "AFC Futsal Level 2",
    scope: "Pelatih kepala klub profesional (PFL)",
    prerequisite: "Memiliki AFC Level 1 + jam terbang",
  },
  {
    value: "AFC Futsal Level 3",
    scope: "Tim Nasional & instruktur pelatih",
    prerequisite: "Memiliki AFC Level 2 + jam terbang tinggi",
  },
  {
    value: "Belum Berlisensi",
    scope: "Belum memenuhi kompetisi yang mensyaratkan lisensi pelatih",
    prerequisite: "Belum memiliki lisensi; nomor lisensi tidak diperlukan",
  },
] as const;

export interface RegistrationRosterEntry {
  playerId: string;
  jerseyNumber: number;
  position: FutsalPosition;
  isCaptain: boolean;
}

export interface RegistrationOfficial {
  role: TournamentOfficialRole;
  fullName: string;
  phone: string;
  idCardNumber?: string;
  licenseType?: string;
  licenseNumber?: string;
}

export interface TournamentEntryPayload {
  eventId: string;
  categoryId: string;
  schoolId: string | null;
  clubId: string | null;
  afkRegencyId: string | null;
  teamName: string;
  managerName: string;
  managerPhone: string;
  officialColorPrimary: string;
  officialColorSecondary: string;
  roster: RegistrationRosterEntry[];
  officials: RegistrationOfficial[];
  crossRegionPermitUrl?: string | null;
}

export interface RosterComposition {
  total: number;
  goalkeepers: number;
  errors: string[];
}

export function getJerseyNumberIssues(
  roster: readonly RegistrationRosterEntry[],
): Map<string, string> {
  const issues = new Map<string, string>();
  const byNumber = new Map<number, RegistrationRosterEntry[]>();

  for (const player of roster) {
    if (!Number.isInteger(player.jerseyNumber) || player.jerseyNumber < 1 || player.jerseyNumber > 99) {
      issues.set(player.playerId, "Nomor wajib diisi dari 1 sampai 99.");
      continue;
    }
    const players = byNumber.get(player.jerseyNumber) ?? [];
    players.push(player);
    byNumber.set(player.jerseyNumber, players);
  }

  for (const [number, players] of byNumber) {
    if (players.length > 1) {
      for (const player of players) issues.set(player.playerId, `Nomor ${number} kembar dalam tim.`);
    }
  }

  return issues;
}

export function calculateTournamentDepositAmount(registrationFee: number): number {
  return Number.isFinite(registrationFee) && registrationFee > 0
    ? Math.round(registrationFee * 0.5)
    : 0;
}

export function validateFutsalRoster(
  roster: readonly RegistrationRosterEntry[],
  minPlayers: number,
  maxPlayers: number,
): RosterComposition {
  const errors: string[] = [];
  const minimum = Math.max(minPlayers, 10);
  const maximum = Math.min(maxPlayers, 14);
  const goalkeepers = roster.filter((player) => player.position === "GK").length;
  const captains = roster.filter((player) => player.isCaptain).length;
  const numbers = roster.map((player) => player.jerseyNumber);

  if (roster.length < minimum || roster.length > maximum) errors.push(`Jumlah pemain harus ${minimum}-${maximum}.`);
  if (goalkeepers < 2) errors.push("Minimal harus ada 2 penjaga gawang.");
  if (numbers.some((number) => !Number.isInteger(number) || number < 1 || number > 99)) {
    errors.push("Nomor punggung harus antara 1 sampai 99.");
  }
  if (new Set(numbers).size !== numbers.length) errors.push("Nomor punggung tidak boleh duplikat.");
  if (captains !== 1) errors.push("Pilih tepat satu kapten.");
  return { total: roster.length, goalkeepers, errors };
}

export function isPlayerWithinBirthCutoff(
  birthDate: string,
  minBirthDate: string | null,
  maxBirthDate: string | null,
): boolean {
  return (!minBirthDate || birthDate >= minBirthDate) && (!maxBirthDate || birthDate <= maxBirthDate);
}

export function toTournamentEntryRpcArgs(input: TournamentEntryPayload): Record<string, unknown> {
  return {
    p_event_id: input.eventId,
    p_category_id: input.categoryId,
    p_school_id: input.schoolId,
    p_club_id: input.clubId,
    p_afk_regency_id: input.afkRegencyId,
    p_team_name: input.teamName,
    p_manager_name: input.managerName,
    p_manager_phone: input.managerPhone,
    p_official_color_primary: input.officialColorPrimary,
    p_official_color_secondary: input.officialColorSecondary,
    p_roster: input.roster.map((player) => ({
      player_id: player.playerId,
      jersey_number: player.jerseyNumber,
      position: player.position,
      is_captain: player.isCaptain,
    })),
    p_cross_region_permit_url: input.crossRegionPermitUrl ?? null,
    p_officials: input.officials.map((official) => ({
      role: official.role,
      full_name: official.fullName,
      phone: official.phone,
      id_card_number: official.idCardNumber ?? null,
      license_type: official.licenseType ?? null,
      license_number: official.licenseNumber ?? null,
    })),
  };
}

export function hasUniqueRequiredOfficials(officials: readonly RegistrationOfficial[]): boolean {
  return ["HEAD_COACH", "TEAM_MANAGER"].every((role) =>
    officials.filter((official) => official.role === role).length === 1,
  );
}
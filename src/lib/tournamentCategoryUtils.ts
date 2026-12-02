export type TournamentCategoryType =
  | "SEKOLAH_SD"
  | "SEKOLAH_SMP"
  | "SEKOLAH_SMA"
  | "MAHASISWA"
  | "AKADEMI_USIA_DINI"
  | "KLUB_UMUM"
  | "KEJURDA_AFK";

export type TournamentCategoryGender = "PUTRA" | "PUTRI" | "CAMPURAN";

export interface TournamentCategoryPreset {
  id: string;
  name: string;
  category_type: TournamentCategoryType;
  gender: TournamentCategoryGender;
  age_limit: number | null;
  min_players: number;
  max_players: number;
  max_officials: number;
  max_teams: number;
  registration_fee: number;
  match_duration_minutes: number;
  extra_time_minutes: number;
  break_duration_minutes: number;
  yellow_card_fine: number;
  red_card_fine: number;
  description: string;
}

export interface CategoryAvailability {
  slotsRemaining: number;
  isRegistrationOpen: boolean;
}

export const TOURNAMENT_CATEGORY_PRESETS: readonly TournamentCategoryPreset[] = [
  {
    id: "sd-u12",
    name: "SD / U-12",
    category_type: "SEKOLAH_SD",
    gender: "PUTRA",
    age_limit: 12,
    min_players: 10,
    max_players: 14,
    max_officials: 4,
    max_teams: 16,
    registration_fee: 0,
    match_duration_minutes: 30,
    extra_time_minutes: 10,
    break_duration_minutes: 10,
    yellow_card_fine: 15_000,
    red_card_fine: 30_000,
    description: "Durasi pertandingan 2 x 15 menit.",
  },
  {
    id: "smp-u15",
    name: "SMP / U-15",
    category_type: "SEKOLAH_SMP",
    gender: "PUTRA",
    age_limit: 15,
    min_players: 10,
    max_players: 14,
    max_officials: 4,
    max_teams: 16,
    registration_fee: 0,
    match_duration_minutes: 40,
    extra_time_minutes: 10,
    break_duration_minutes: 10,
    yellow_card_fine: 20_000,
    red_card_fine: 40_000,
    description: "Durasi pertandingan 2 x 20 menit.",
  },
  {
    id: "sma-u18",
    name: "SMA/SMK / U-18",
    category_type: "SEKOLAH_SMA",
    gender: "PUTRA",
    age_limit: 18,
    min_players: 10,
    max_players: 14,
    max_officials: 4,
    max_teams: 16,
    registration_fee: 0,
    match_duration_minutes: 40,
    extra_time_minutes: 10,
    break_duration_minutes: 10,
    yellow_card_fine: 25_000,
    red_card_fine: 50_000,
    description: "Durasi pertandingan 2 x 20 menit.",
  },
  {
    id: "mahasiswa",
    name: "Mahasiswa / Perguruan Tinggi",
    category_type: "MAHASISWA",
    gender: "PUTRA",
    age_limit: null,
    min_players: 10,
    max_players: 14,
    max_officials: 4,
    max_teams: 16,
    registration_fee: 0,
    match_duration_minutes: 40,
    extra_time_minutes: 10,
    break_duration_minutes: 10,
    yellow_card_fine: 25_000,
    red_card_fine: 50_000,
    description: "Durasi pertandingan 2 x 20 menit.",
  },
  {
    id: "klub-umum",
    name: "Klub Umum / Open Tournament",
    category_type: "KLUB_UMUM",
    gender: "PUTRA",
    age_limit: null,
    min_players: 10,
    max_players: 14,
    max_officials: 4,
    max_teams: 16,
    registration_fee: 0,
    match_duration_minutes: 40,
    extra_time_minutes: 10,
    break_duration_minutes: 10,
    yellow_card_fine: 30_000,
    red_card_fine: 60_000,
    description: "Durasi pertandingan 2 x 20 menit.",
  },
  {
    id: "kejurda-afk",
    name: "Kejurda Antar-AFK Kabupaten/Kota",
    category_type: "KEJURDA_AFK",
    gender: "PUTRA",
    age_limit: null,
    min_players: 10,
    max_players: 14,
    max_officials: 5,
    max_teams: 16,
    registration_fee: 0,
    match_duration_minutes: 40,
    extra_time_minutes: 10,
    break_duration_minutes: 10,
    yellow_card_fine: 50_000,
    red_card_fine: 100_000,
    description: "Durasi pertandingan 2 x 20 menit bersih.",
  },
];

export function calculateBirthDateCutOff(
  tournamentYear: number,
  ageLimit: number,
): { minBirthDate: string; maxBirthDate: string } {
  if (!Number.isInteger(tournamentYear) || tournamentYear < 1900) {
    throw new RangeError("Tahun turnamen harus berupa tahun yang valid.");
  }
  if (!Number.isInteger(ageLimit) || ageLimit < 1) {
    throw new RangeError("Batas usia harus berupa bilangan bulat positif.");
  }

  // Youth categories use four inclusive birth-year cohorts from the January 1 cutoff.
  const oldestBirthYear = tournamentYear - ageLimit;
  const youngestBirthYear = oldestBirthYear + 3;
  return {
    minBirthDate: `${oldestBirthYear}-01-01`,
    maxBirthDate: `${youngestBirthYear}-12-31`,
  };
}

export function validateCategoryLimits(
  minPlayers: number,
  maxPlayers: number,
  maxOfficials: number,
  maxTeams: number,
): boolean {
  return [minPlayers, maxPlayers, maxOfficials, maxTeams].every(Number.isInteger)
    && minPlayers > 0
    && maxPlayers >= minPlayers
    && maxOfficials >= 1
    && maxTeams >= 2;
}

export function isCategorySlotAvailable(maxTeams: number, registeredCount: number): boolean {
  return Number.isFinite(maxTeams)
    && Number.isFinite(registeredCount)
    && maxTeams >= 1
    && registeredCount < maxTeams;
}

export function calculateCategoryAvailability(
  maxTeams: number,
  registeredCount: number,
  isActive: boolean,
  registrationDeadline: string | null,
  now: Date = new Date(),
): CategoryAvailability {
  const slotsRemaining = Math.max(0, Math.floor(maxTeams) - Math.max(0, Math.floor(registeredCount)));
  const deadlineTime = registrationDeadline ? new Date(registrationDeadline).getTime() : null;
  const deadlineIsValid = deadlineTime === null || Number.isFinite(deadlineTime);
  const deadlineIsOpen = deadlineTime === null || (deadlineIsValid && deadlineTime >= now.getTime());

  return {
    slotsRemaining,
    isRegistrationOpen: Boolean(isActive && slotsRemaining > 0 && deadlineIsOpen),
  };
}
export type TournamentCategoryType =
  | "SEKOLAH_SD"
  | "SEKOLAH_SMP"
  | "SEKOLAH_SMA"
  | "MAHASISWA"
  | "AKADEMI_USIA_DINI"
  | "KLUB_UMUM"
  | "KEJURDA_AFK";

export type RosterPlayerStatus =
  | "ELIGIBLE"
  | "AGE_INVALID"
  | "AFFILIATION_INVALID"
  | "DUAL_REPRESENTATION"
  | "DOCUMENT_UNVERIFIED"
  | "SUSPENDED";

export type EventTeamStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "NEEDS_REVISION"
  | "SCREENING_PASSED"
  | "OFFICIALLY_APPROVED"
  | "REJECTED";

export interface ScreeningCategory {
  categoryType: TournamentCategoryType;
  minBirthDate: string | null;
  maxBirthDate: string | null;
  minPlayers: number;
  maxPlayers: number;
}

export interface ScreeningTeam {
  id: string;
  eventId: string;
  schoolId: string | null;
  clubId: string | null;
  afkRegencyId: string | null;
  status: EventTeamStatus;
}

export interface ScreeningPlayer {
  id: string;
  birthDate: string;
  verificationStatus: "pending" | "verified" | "rejected" | "suspended";
  schoolId: string | null;
  clubId: string | null;
}

export interface ScreeningRosterRow {
  teamId: string;
  playerId: string;
}

export interface ScreeningDetail {
  playerId: string;
  status: RosterPlayerStatus;
  reason: string | null;
}

export interface TeamScreeningSummary {
  totalPlayers: number;
  eligibleCount: number;
  invalidCount: number;
  teamStatus: EventTeamStatus;
  details: ScreeningDetail[];
}

function isSchoolCategory(categoryType: TournamentCategoryType): boolean {
  return categoryType === "SEKOLAH_SD"
    || categoryType === "SEKOLAH_SMP"
    || categoryType === "SEKOLAH_SMA";
}

function isClubCategory(categoryType: TournamentCategoryType): boolean {
  return categoryType === "AKADEMI_USIA_DINI" || categoryType === "KLUB_UMUM";
}

export function getRosterPlayerScreeningStatus(
  category: ScreeningCategory,
  team: ScreeningTeam,
  player: ScreeningPlayer,
  rosterRows: readonly ScreeningRosterRow[],
  teams: readonly ScreeningTeam[],
): RosterPlayerStatus {
  if (player.verificationStatus === "suspended") return "SUSPENDED";
  if (player.verificationStatus !== "verified") return "DOCUMENT_UNVERIFIED";

  if (category.maxBirthDate && player.birthDate < category.maxBirthDate) return "AGE_INVALID";
  if (category.minBirthDate && player.birthDate > category.minBirthDate) return "AGE_INVALID";

  const representedInAnotherTeam = rosterRows.some((row) => {
    if (row.playerId !== player.id || row.teamId === team.id) return false;
    const otherTeam = teams.find((candidate) => candidate.id === row.teamId);
    return Boolean(otherTeam
      && otherTeam.eventId === team.eventId
      && otherTeam.status !== "REJECTED");
  });
  if (representedInAnotherTeam) return "DUAL_REPRESENTATION";

  if (isSchoolCategory(category.categoryType)
    && (!team.schoolId || player.schoolId !== team.schoolId)) {
    return "AFFILIATION_INVALID";
  }

  if (isClubCategory(category.categoryType)
    && (!team.clubId || player.clubId !== team.clubId)) {
    return "AFFILIATION_INVALID";
  }

  return "ELIGIBLE";
}

export function validateTeamRosterQuota(
  category: ScreeningCategory,
  statuses: readonly RosterPlayerStatus[],
): TeamScreeningSummary {
  const eligibleCount = statuses.filter((status) => status === "ELIGIBLE").length;
  const invalidCount = statuses.length - eligibleCount;
  const teamStatus: EventTeamStatus = invalidCount > 0
    || statuses.length < category.minPlayers
    || statuses.length > category.maxPlayers
    ? "NEEDS_REVISION"
    : "SCREENING_PASSED";

  return {
    totalPlayers: statuses.length,
    eligibleCount,
    invalidCount,
    teamStatus,
    details: [],
  };
}

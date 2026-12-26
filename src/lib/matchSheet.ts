export const MATCH_INCIDENT_TYPES = [
  "goal",
  "own_goal",
  "penalty_goal",
  "yellow_card",
  "red_card",
  "foul",
  "timeout",
  "foul_accumulated",
] as const;

export type MatchIncidentType = (typeof MATCH_INCIDENT_TYPES)[number];
export type MatchPeriod =
  "half_1" | "half_2" | "extra_time_1" | "extra_time_2" | "penalty_shootout";
export type MatchStatus =
  "scheduled" | "in_progress" | "completed" | "postponed" | "cancelled" | "abandoned";

export interface MatchIncident {
  team: "team_a" | "team_b";
  period: MatchPeriod;
  incident_type: MatchIncidentType;
}

export interface EventMatch {
  status: MatchStatus;
}

export interface MatchWithEvent extends EventMatch {
  referee_1_id: string | null;
  referee_2_id: string | null;
  referee_3_id: string | null;
  timekeeper_id: string | null;
  event: { kabupaten_kota_id: string | null };
}

const MATCH_ERROR_MESSAGES: Record<string, string> = {
  LEAD_AND_SECOND_REFEREE_REQUIRED:
    "Wasit 1 dan Wasit 2 harus ditetapkan sebelum pertandingan dapat dimulai.",
  MATCH_OFFICIAL_NOT_CONFIRMED_FOR_EVENT:
    "Petugas yang dipilih belum mengonfirmasi penugasan pada event ini.",
  MATCH_OFFICIAL_DUPLICATED:
    "Satu petugas tidak boleh menempati dua posisi dalam pertandingan yang sama.",
  MATCH_OFFICIAL_ASSIGNMENT_FORBIDDEN:
    "Hanya admin AFP/AFK yang berwenang dapat menetapkan perangkat pertandingan.",
  MATCH_SHEET_FINALIZED: "Lembar pertandingan sudah difinalisasi dan tidak dapat diubah.",
};

/** Turns a match rule code from the backend into a readable error. */
export function toMatchError(error: { message: string }): Error {
  const code = Object.keys(MATCH_ERROR_MESSAGES).find((key) => error.message.includes(key));
  return new Error(code ? MATCH_ERROR_MESSAGES[code] : error.message);
}

export function calculateMatchScore(incidents: MatchIncident[]): {
  scoreA: number;
  scoreB: number;
} {
  return incidents.reduce(
    (score, incident) => {
      if (
        incident.incident_type !== "goal" &&
        incident.incident_type !== "penalty_goal" &&
        incident.incident_type !== "own_goal"
      ) {
        return score;
      }

      const scoringTeam =
        incident.incident_type === "own_goal"
          ? incident.team === "team_a"
            ? "team_b"
            : "team_a"
          : incident.team;
      if (scoringTeam === "team_a") score.scoreA += 1;
      else score.scoreB += 1;
      return score;
    },
    { scoreA: 0, scoreB: 0 },
  );
}

export function countAccumulatedFouls(
  incidents: MatchIncident[],
  period: MatchPeriod,
): { foulsA: number; foulsB: number; warningA: boolean; warningB: boolean } {
  const counts = incidents.reduce(
    (result, incident) => {
      if (
        incident.period !== period ||
        (incident.incident_type !== "foul" && incident.incident_type !== "foul_accumulated")
      ) {
        return result;
      }
      if (incident.team === "team_a") result.foulsA += 1;
      else result.foulsB += 1;
      return result;
    },
    { foulsA: 0, foulsB: 0, warningA: false, warningB: false },
  );

  counts.warningA = counts.foulsA >= 5;
  counts.warningB = counts.foulsB >= 5;
  return counts;
}

export function canManageMatchSheet(
  userId: string,
  userRole: import("@/repositories/auth/auth-types").AppRole,
  match: MatchWithEvent,
  userKabupatenKotaId?: string | null,
): boolean {
  if (userRole === "admin_provinsi") return true;
  if (userRole === "admin_kab_kota") {
    return Boolean(userKabupatenKotaId && match.event.kabupaten_kota_id === userKabupatenKotaId);
  }
  return (
    userRole === "wasit" &&
    [match.referee_1_id, match.referee_2_id, match.referee_3_id, match.timekeeper_id].includes(
      userId,
    )
  );
}

export function isMatchSheetLocked(match: EventMatch): boolean {
  return match.status === "completed" || match.status === "abandoned";
}

export interface MatchIncidentInput {
  minute: number;
  teamName: string;
  playerNumber: string;
  playerName?: string;
  team?: "team_a" | "team_b";
  period?: MatchPeriod;
  existingIncidents?: MatchIncident[];
  incidentType: string;
  description: string;
}

export function getMaximumIncidentMinute(period: MatchPeriod): number {
  if (period === "extra_time_1" || period === "extra_time_2") return 10;
  if (period === "penalty_shootout") return 120;
  return 20;
}

export function getScoreAfterGoal(
  scoreTeamA: number,
  scoreTeamB: number,
  team: "team_a" | "team_b",
): { scoreTeamA: number; scoreTeamB: number } {
  if (
    !Number.isSafeInteger(scoreTeamA) ||
    !Number.isSafeInteger(scoreTeamB) ||
    scoreTeamA < 0 ||
    scoreTeamB < 0
  ) {
    throw new RangeError("Skor harus berupa bilangan bulat non-negatif");
  }

  return team === "team_a"
    ? { scoreTeamA: scoreTeamA + 1, scoreTeamB }
    : { scoreTeamA, scoreTeamB: scoreTeamB + 1 };
}

export function validateMatchIncident(input: MatchIncidentInput): string | null {
  const maximumMinute = input.period ? getMaximumIncidentMinute(input.period) : 20;
  if (!Number.isInteger(input.minute) || input.minute < 0 || input.minute > maximumMinute) {
    return `Menit pertandingan harus antara 0 dan ${maximumMinute} untuk babak ini`;
  }
  if (!input.teamName.trim() || input.teamName.length > 120) {
    return "Nama tim wajib diisi dan maksimal 120 karakter";
  }
  if (input.playerNumber.length > 12) {
    return "Nomor pemain maksimal 12 karakter";
  }
  if (
    (input.incidentType === "yellow_card" || input.incidentType === "red_card") &&
    !input.playerNumber.trim() &&
    !input.playerName?.trim()
  ) {
    return "Masukkan nomor punggung atau nama pemain untuk pencatatan kartu";
  }
  if (!(MATCH_INCIDENT_TYPES as readonly string[]).includes(input.incidentType)) {
    return "Jenis kejadian tidak valid";
  }
  if (
    input.incidentType === "timeout" &&
    input.team &&
    input.period &&
    input.existingIncidents?.some(
      (incident) =>
        incident.team === input.team &&
        incident.period === input.period &&
        incident.incident_type === "timeout",
    )
  ) {
    return "Setiap tim hanya mendapat satu timeout per babak";
  }
  if (input.description.length > 500) {
    return "Keterangan maksimal 500 karakter";
  }
  return null;
}

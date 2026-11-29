export const MATCH_INCIDENT_TYPES = [
  "goal",
  "yellow_card",
  "red_card",
  "foul_accumulated",
] as const;

export type MatchIncidentType = (typeof MATCH_INCIDENT_TYPES)[number];

export interface MatchIncidentInput {
  minute: number;
  teamName: string;
  playerNumber: string;
  incidentType: string;
  description: string;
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
  if (!Number.isInteger(input.minute) || input.minute < 0 || input.minute > 120) {
    return "Menit pertandingan harus antara 0 dan 120";
  }
  if (!input.teamName.trim() || input.teamName.length > 120) {
    return "Nama tim wajib diisi dan maksimal 120 karakter";
  }
  if (input.playerNumber.length > 12) {
    return "Nomor pemain maksimal 12 karakter";
  }
  if (!(MATCH_INCIDENT_TYPES as readonly string[]).includes(input.incidentType)) {
    return "Jenis kejadian tidak valid";
  }
  if (input.description.length > 500) {
    return "Keterangan maksimal 500 karakter";
  }
  return null;
}

export interface PlayerMatchLog {
  matchId: string;
  matchDate: string;
  tournamentName: string;
  teamName: string;
  opponentName: string;
  teamScore: number;
  opponentScore: number;
  lineupRole: "STARTER" | "SUBSTITUTE";
  incidentMarks: Array<{ incidentTypeCode: string; minute: number }>;
}

export interface PlayerTournamentHistory {
  eventId: string;
  eventName: string;
  teamName: string;
  matchesPlayed: number;
}

export interface PlayerCareerCertificate {
  id: string;
  certificateNumber: string;
  certificateType: string;
  recipientName: string;
  recipientRole: string;
  teamName: string | null;
  achievementLabel: string | null;
  verificationCode: string;
  issuedAt: string;
  metadata: unknown;
}

export interface PlayerCareerStats {
  totalMatches: number;
  starterCount: number;
  substituteCount: number;
  estimatedMinutesPlayed: number;
  totalGoals: number;
  penaltyGoals: number;
  totalAssists: number;
  yellowCards: number;
  redCards: number;
  cleanSheets: number;
  tournamentsCount: number;
  matchHistory: PlayerMatchLog[];
  certificatesList: PlayerCareerCertificate[];
}

export function calculateDisciplineScore(yellows: number, reds: number): number {
  return Math.max(0, yellows) + (3 * Math.max(0, reds));
}

export function calculateGoalRatio(goals: number, matches: number): string {
  if (matches <= 0) return "0.00";
  return (Math.max(0, goals) / matches).toFixed(2);
}

export function formatMatchResult(
  teamScore: number,
  opponentScore: number,
  isHome: boolean,
): "WIN" | "DRAW" | "LOSS" {
  const normalizedTeamScore = isHome ? teamScore : teamScore;
  const normalizedOpponentScore = isHome ? opponentScore : opponentScore;
  if (normalizedTeamScore > normalizedOpponentScore) return "WIN";
  if (normalizedTeamScore === normalizedOpponentScore) return "DRAW";
  return "LOSS";
}

export function normalizeCareerStats(value: unknown): PlayerCareerStats {
  const row = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const list = (key: string): unknown[] =>
    Array.isArray(row[key]) ? row[key] as unknown[] : [];

  return {
    totalMatches: Number(row.total_matches ?? row.totalMatches ?? 0),
    starterCount: Number(row.starter_count ?? row.starterCount ?? 0),
    substituteCount: Number(row.substitute_count ?? row.substituteCount ?? 0),
    estimatedMinutesPlayed: Number(row.estimated_minutes_played ?? row.estimatedMinutesPlayed ?? 0),
    totalGoals: Number(row.total_goals ?? row.totalGoals ?? 0),
    penaltyGoals: Number(row.penalty_goals ?? row.penaltyGoals ?? 0),
    totalAssists: Number(row.total_assists ?? row.totalAssists ?? 0),
    yellowCards: Number(row.yellow_cards ?? row.yellowCards ?? 0),
    redCards: Number(row.red_cards ?? row.redCards ?? 0),
    cleanSheets: Number(row.clean_sheets ?? row.cleanSheets ?? 0),
    tournamentsCount: Number(row.tournaments_count ?? row.tournamentsCount ?? 0),
    matchHistory: list("match_history").map((item) => {
      const match = item as Record<string, unknown>;
      return {
        matchId: String(match.match_id ?? match.matchId ?? ""),
        matchDate: String(match.match_date ?? match.matchDate ?? ""),
        tournamentName: String(match.tournament_name ?? match.tournamentName ?? ""),
        teamName: String(match.team_name ?? match.teamName ?? ""),
        opponentName: String(match.opponent_name ?? match.opponentName ?? ""),
        teamScore: Number(match.team_score ?? match.teamScore ?? 0),
        opponentScore: Number(match.opponent_score ?? match.opponentScore ?? 0),
        lineupRole: match.lineup_role === "SUBSTITUTE" ? "SUBSTITUTE" : "STARTER",
        incidentMarks: Array.isArray(match.incident_marks)
          ? (match.incident_marks as Array<Record<string, unknown>>).map((incident) => ({
            incidentTypeCode: String(incident.incident_type_code ?? ""),
            minute: Number(incident.minute ?? 0),
          }))
          : [],
      };
    }),
    certificatesList: list("certificates_list").map((item) => {
      const certificate = item as Record<string, unknown>;
      return {
        id: String(certificate.id ?? ""),
        certificateNumber: String(certificate.certificate_number ?? ""),
        certificateType: String(certificate.certificate_type ?? ""),
        recipientName: String(certificate.recipient_name ?? ""),
        recipientRole: String(certificate.recipient_role ?? ""),
        teamName: typeof certificate.team_name === "string" ? certificate.team_name : null,
        achievementLabel: typeof certificate.achievement_label === "string" ? certificate.achievement_label : null,
        verificationCode: String(certificate.verification_code ?? ""),
        issuedAt: String(certificate.issued_at ?? ""),
        metadata: certificate.metadata,
      };
    }),
  };
}

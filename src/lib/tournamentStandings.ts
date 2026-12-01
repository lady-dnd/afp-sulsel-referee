export interface TeamStanding {
  teamId: string;
  teamName: string;
  groupName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  yellowCards: number;
  redCards: number;
  fairPlayPoints: number;
  rank: number;
}

export interface StandingTeam {
  id?: string;
  teamId?: string;
  team_id?: string;
  team_name?: string;
  teamName?: string;
  group_name?: string;
  groupName?: string;
}

export interface StandingMatch {
  status?: string;
  status_code?: string;
  team_a_name?: string;
  team_b_name?: string;
  teamAName?: string;
  teamBName?: string;
  home_team_id?: string;
  away_team_id?: string;
  homeTeamId?: string;
  awayTeamId?: string;
  score_a?: number;
  score_b?: number;
  score_team_a?: number;
  score_team_b?: number;
  scoreA?: number;
  scoreB?: number;
  category_id?: string;
  categoryId?: string;
  group_name?: string;
  groupName?: string;
}

export interface ScorerIncident {
  player_id?: string;
  playerId?: string;
  team_id?: string;
  teamId?: string;
  incident_type_code?: string;
  incidentTypeCode?: string;
  incident_type?: string;
}

export interface ScorerRoster {
  player_id?: string;
  playerId?: string;
  team_id?: string;
  teamId?: string;
  jersey_number?: number;
  jerseyNumber?: number;
  playerName?: string;
  full_name?: string;
  fullName?: string;
  teamName?: string;
  team_name?: string;
}

export interface FairPlayRow {
  teamId: string;
  teamName: string;
  yellowCards: number;
  redCards: number;
  fairPlayPoints: number;
}

export interface TopScorer {
  playerId: string;
  fullName: string;
  teamId: string;
  teamName: string;
  jerseyNumber: number | null;
  totalGoals: number;
  regularGoals: number;
  penaltyGoals: number;
  rank: number;
}

export function calculateFairPlayPoints(yellowCards: number, redCards: number): number {
  return Math.max(0, yellowCards) + (3 * Math.max(0, redCards));
}

function teamId(team: StandingTeam): string {
  return team.teamId ?? team.team_id ?? team.id ?? "";
}

function teamName(team: StandingTeam): string {
  return team.teamName ?? team.team_name ?? "";
}

function completed(match: StandingMatch): boolean {
  return match.status === "completed" || match.status_code === "completed";
}

export function calculateGroupStandings(
  teams: StandingTeam[],
  matches: StandingMatch[],
): TeamStanding[] {
  const result = new Map<string, TeamStanding>();

  for (const team of teams) {
    const id = teamId(team);
    if (!id) continue;
    result.set(id, {
      teamId: id,
      teamName: teamName(team),
      groupName: team.groupName ?? team.group_name ?? "Umum",
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      points: 0,
      yellowCards: 0,
      redCards: 0,
      fairPlayPoints: 0,
      rank: 0,
    });
  }

  for (const match of matches.filter(completed)) {
    const homeId = match.homeTeamId ?? match.home_team_id;
    const awayId = match.awayTeamId ?? match.away_team_id;
    const homeName = match.teamAName ?? match.team_a_name;
    const awayName = match.teamBName ?? match.team_b_name;
    const homeTeamId = homeId ?? teams.find((team) => teamName(team) === homeName)?.id
      ?? teams.find((team) => teamName(team) === homeName)?.teamId
      ?? teams.find((team) => teamName(team) === homeName)?.team_id;
    const awayTeamId = awayId ?? teams.find((team) => teamName(team) === awayName)?.id
      ?? teams.find((team) => teamName(team) === awayName)?.teamId
      ?? teams.find((team) => teamName(team) === awayName)?.team_id;

    const homeScore = match.scoreA ?? match.score_a ?? match.score_team_a ?? 0;
    const awayScore = match.scoreB ?? match.score_b ?? match.score_team_b ?? 0;

    const home = homeTeamId ? result.get(homeTeamId) : undefined;
    const away = awayTeamId ? result.get(awayTeamId) : undefined;
    if (!home || !away) continue;

    home.played += 1;
    away.played += 1;
    home.goalsFor += homeScore;
    home.goalsAgainst += awayScore;
    away.goalsFor += awayScore;
    away.goalsAgainst += homeScore;

    if (homeScore > awayScore) {
      home.won += 1;
      away.lost += 1;
      home.points += 3;
    } else if (homeScore < awayScore) {
      away.won += 1;
      home.lost += 1;
      away.points += 3;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
    }
  }

  for (const standing of result.values()) {
    standing.goalDifference = standing.goalsFor - standing.goalsAgainst;
  }

  const grouped = new Map<string, TeamStanding[]>();
  for (const standing of result.values()) {
    const rows = grouped.get(standing.groupName) ?? [];
    rows.push(standing);
    grouped.set(standing.groupName, rows);
  }

  for (const rows of grouped.values()) {
    rows.sort((left, right) =>
      right.points - left.points
      || right.goalDifference - left.goalDifference
      || right.goalsFor - left.goalsFor
      || left.fairPlayPoints - right.fairPlayPoints
      || left.teamName.localeCompare(right.teamName, "id"),
    );
    rows.forEach((standing, index) => {
      standing.rank = index + 1;
    });
  }

  return [...result.values()].sort((left, right) =>
    left.groupName.localeCompare(right.groupName, "id")
    || left.rank - right.rank,
  );
}

export function calculateTopScorers(
  incidents: ScorerIncident[],
  rosters: ScorerRoster[] = [],
): TopScorer[] {
  const aggregates = new Map<string, {
    playerId: string;
    teamId: string;
    regularGoals: number;
    penaltyGoals: number;
  }>();

  for (const incident of incidents) {
    const type = incident.incident_type_code ?? incident.incidentTypeCode ?? incident.incident_type;
    if (type !== "goal" && type !== "penalty_goal") continue;

    const playerId = incident.playerId ?? incident.player_id;
    if (!playerId) continue;
    const teamId = incident.teamId ?? incident.team_id
      ?? rosters.find((roster) => (roster.playerId ?? roster.player_id) === playerId)?.teamId
      ?? rosters.find((roster) => (roster.playerId ?? roster.player_id) === playerId)?.team_id
      ?? "";
    const row = aggregates.get(playerId) ?? {
      playerId,
      teamId,
      regularGoals: 0,
      penaltyGoals: 0,
    };
    if (type === "goal") row.regularGoals += 1;
    if (type === "penalty_goal") row.penaltyGoals += 1;
    aggregates.set(playerId, row);
  }

  const rows = [...aggregates.values()].map((row) => {
    const roster = rosters.find((item) =>
      (item.playerId ?? item.player_id) === row.playerId
      && (row.teamId === "" || (item.teamId ?? item.team_id) === row.teamId),
    );
    const totalGoals = row.regularGoals + row.penaltyGoals;
    return {
      playerId: row.playerId,
      fullName: roster?.fullName ?? roster?.full_name ?? roster?.playerName ?? row.playerId,
      teamId: row.teamId,
      teamName: roster?.teamName ?? roster?.team_name ?? "",
      jerseyNumber: roster?.jerseyNumber ?? roster?.jersey_number ?? null,
      totalGoals,
      regularGoals: row.regularGoals,
      penaltyGoals: row.penaltyGoals,
      rank: 0,
    };
  }).sort((left, right) =>
    right.totalGoals - left.totalGoals
    || left.fullName.localeCompare(right.fullName, "id")
    || left.teamName.localeCompare(right.teamName, "id"),
  );

  rows.forEach((row, index) => { row.rank = index + 1; });
  return rows;
}

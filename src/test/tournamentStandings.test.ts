import { describe, expect, it } from "vitest";
import {
  calculateFairPlayPoints,
  calculateGroupStandings,
  calculateTopScorers,
  type StandingTeam,
  type StandingMatch,
  type ScorerIncident,
  type ScorerRoster,
} from "@/lib/tournamentStandings";

const teams: StandingTeam[] = [
  { id: "a", team_name: "Tim Alpha", group_name: "A" },
  { id: "b", team_name: "Tim Bravo", group_name: "A" },
  { id: "c", team_name: "Tim Candra", group_name: "A" },
];

const completed = (
  homeTeamId: string,
  awayTeamId: string,
  scoreA: number,
  scoreB: number,
): StandingMatch => ({
  status: "completed",
  home_team_id: homeTeamId,
  away_team_id: awayTeamId,
  score_a: scoreA,
  score_b: scoreB,
});

describe("tournament standings", () => {
  it("awards 3 points for win, 1 for draw, and 0 for loss", () => {
    const standings = calculateGroupStandings(teams, [
      completed("a", "b", 2, 1),
      completed("a", "c", 1, 1),
      completed("b", "c", 0, 2),
    ]);

    expect(standings.find((row) => row.teamId === "a")).toMatchObject({
      played: 2,
      won: 1,
      drawn: 1,
      lost: 0,
      points: 4,
    });
    expect(standings.find((row) => row.teamId === "b")).toMatchObject({
      played: 2,
      won: 0,
      drawn: 0,
      lost: 2,
      points: 0,
    });
  });

  it("breaks point ties by goal difference, then goals for", () => {
    const standings = calculateGroupStandings(teams, [
      completed("a", "b", 4, 0),
      completed("c", "a", 1, 1),
      completed("b", "c", 0, 3),
    ]);

    expect(standings[0].teamId).toBe("a");
    expect(standings[0].goalDifference).toBe(4);
  });

  it("ignores own goals in the top scorer list", () => {
    const incidents: ScorerIncident[] = [
      { player_id: "p1", incident_type_code: "goal" },
      { player_id: "p1", incident_type_code: "penalty_goal" },
      { player_id: "p1", incident_type_code: "own_goal" },
      { player_id: "p2", incident_type_code: "goal" },
    ];
    const rosters: ScorerRoster[] = [
      { player_id: "p1", team_id: "a", jersey_number: 9, full_name: "Pemain Satu", team_name: "Tim Alpha" },
      { player_id: "p2", team_id: "b", jersey_number: 10, full_name: "Pemain Dua", team_name: "Tim Bravo" },
    ];

    const scorers = calculateTopScorers(incidents, rosters);
    expect(scorers[0]).toMatchObject({
      playerId: "p1",
      regularGoals: 1,
      penaltyGoals: 1,
      totalGoals: 2,
      rank: 1,
    });
  });

  it("calculates fair play weight as 1 per yellow and 3 per red", () => {
    expect(calculateFairPlayPoints(4, 2)).toBe(10);
  });
});

import { describe, expect, it } from "vitest";
import {
  calculateDisciplineScore,
  calculateGoalRatio,
  formatMatchResult,
  normalizeCareerStats,
} from "@/lib/playerCareerStats";

describe("player career stats", () => {
  it("calculates discipline burden", () => {
    expect(calculateDisciplineScore(3, 2)).toBe(9);
  });

  it("calculates goal ratio and handles zero matches", () => {
    expect(calculateGoalRatio(3, 4)).toBe("0.75");
    expect(calculateGoalRatio(5, 0)).toBe("0.00");
  });

  it("formats win, draw, and loss results", () => {
    expect(formatMatchResult(4, 2, true)).toBe("WIN");
    expect(formatMatchResult(2, 2, false)).toBe("DRAW");
    expect(formatMatchResult(1, 3, true)).toBe("LOSS");
  });

  it("normalizes career counts and match history", () => {
    const stats = normalizeCareerStats({
      total_matches: 8,
      starter_count: 6,
      substitute_count: 2,
      estimated_minutes_played: 260,
      total_goals: 5,
      penalty_goals: 1,
      total_assists: 3,
      yellow_cards: 2,
      red_cards: 1,
      clean_sheets: 2,
      tournaments_count: 3,
      match_history: [{ match_id: "m1", match_date: "2026-12-01", lineup_role: "STARTER", team_score: 3, opponent_score: 1 }],
      certificates_list: [],
    });
    expect(stats.totalMatches).toBe(8);
    expect(stats.estimatedMinutesPlayed).toBe(260);
    expect(stats.cleanSheets).toBe(2);
    expect(stats.matchHistory[0].lineupRole).toBe("STARTER");
  });

  it("counts goalkeeper clean sheets separately from normal player rows", () => {
    const stats = normalizeCareerStats({ clean_sheets: 1, total_matches: 4 });
    expect(stats.cleanSheets).toBe(1);
  });
});

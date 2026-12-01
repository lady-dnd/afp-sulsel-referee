import { describe, expect, it } from "vitest";
import {
  countAccumulatedFouls,
  getMaximumIncidentMinute,
  getScoreAfterGoal,
  validateMatchIncident,
  type MatchIncident,
} from "@/lib/matchSheet";

const validIncident = {
  minute: 12,
  teamName: "AFP Sulsel A",
  playerNumber: "10",
  incidentType: "goal",
  description: "",
};

describe("match sheet rules", () => {
  it("increments only the scoring team's score", () => {
    expect(getScoreAfterGoal(2, 1, "team_a")).toEqual({ scoreTeamA: 3, scoreTeamB: 1 });
    expect(getScoreAfterGoal(2, 1, "team_b")).toEqual({ scoreTeamA: 2, scoreTeamB: 2 });
  });

  it("rejects invalid scores", () => {
    expect(() => getScoreAfterGoal(-1, 0, "team_a")).toThrow(RangeError);
    expect(() => getScoreAfterGoal(1.5, 0, "team_b")).toThrow(RangeError);
  });

  it("accepts a valid incident", () => {
    expect(validateMatchIncident(validIncident)).toBeNull();
  });

  it("counts accumulated fouls only for the active period and warns from five", () => {
    const incidents: MatchIncident[] = [
      ...Array.from({ length: 5 }, () => ({ team: "team_a" as const, period: "half_1" as const, incident_type: "foul" as const })),
      ...Array.from({ length: 4 }, () => ({ team: "team_b" as const, period: "half_1" as const, incident_type: "foul_accumulated" as const })),
      { team: "team_b", period: "half_2", incident_type: "foul" },
    ];

    expect(countAccumulatedFouls(incidents, "half_1")).toEqual({ foulsA: 5, foulsB: 4, warningA: true, warningB: false });
    expect(countAccumulatedFouls(incidents, "half_2")).toEqual({ foulsA: 0, foulsB: 1, warningA: false, warningB: false });
  });

  it("limits incidents to their period duration", () => {
    expect(getMaximumIncidentMinute("half_1")).toBe(20);
    expect(getMaximumIncidentMinute("extra_time_1")).toBe(10);
    expect(validateMatchIncident({ ...validIncident, period: "half_1", minute: 21 })).not.toBeNull();
    expect(validateMatchIncident({ ...validIncident, period: "half_1", minute: 20 })).toBeNull();
    expect(validateMatchIncident({ ...validIncident, period: "extra_time_1", minute: 11 })).not.toBeNull();
  });

  it("requires a player number or name for cards", () => {
    expect(validateMatchIncident({ ...validIncident, playerNumber: "", incidentType: "yellow_card" })).not.toBeNull();
    expect(validateMatchIncident({ ...validIncident, playerNumber: "", playerName: "Rudi", incidentType: "red_card" })).toBeNull();
  });

  it("limits each team to one timeout per period", () => {
    const existingIncidents: MatchIncident[] = [
      { team: "team_a", period: "half_1", incident_type: "timeout" },
    ];

    expect(validateMatchIncident({
      ...validIncident,
      team: "team_a",
      period: "half_1",
      existingIncidents,
      incidentType: "timeout",
    })).not.toBeNull();
    expect(validateMatchIncident({
      ...validIncident,
      team: "team_b",
      period: "half_1",
      existingIncidents,
      incidentType: "timeout",
    })).toBeNull();
  });

  it.each([
    [{ ...validIncident, minute: -1 }, "minute"],
    [{ ...validIncident, minute: 21 }, "minute"],
    [{ ...validIncident, minute: 1.5 }, "minute"],
    [{ ...validIncident, teamName: " " }, "team"],
    [{ ...validIncident, playerNumber: "1234567890123" }, "player number"],
    [{ ...validIncident, incidentType: "penalty" }, "incident type"],
    [{ ...validIncident, description: "x".repeat(501) }, "description"],
  ])("rejects invalid %s input", (input) => {
    expect(validateMatchIncident(input)).not.toBeNull();
  });
});

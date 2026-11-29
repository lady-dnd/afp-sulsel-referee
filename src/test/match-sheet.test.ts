import { describe, expect, it } from "vitest";
import { getScoreAfterGoal, validateMatchIncident } from "@/lib/matchSheet";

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

  it.each([
    [{ ...validIncident, minute: -1 }, "minute"],
    [{ ...validIncident, minute: 121 }, "minute"],
    [{ ...validIncident, minute: 1.5 }, "minute"],
    [{ ...validIncident, teamName: " " }, "team"],
    [{ ...validIncident, playerNumber: "1234567890123" }, "player number"],
    [{ ...validIncident, incidentType: "penalty" }, "incident type"],
    [{ ...validIncident, description: "x".repeat(501) }, "description"],
  ])("rejects invalid %s input", (input) => {
    expect(validateMatchIncident(input)).not.toBeNull();
  });
});

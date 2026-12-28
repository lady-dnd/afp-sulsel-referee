import { describe, expect, it } from "vitest";
import {
  calculateMatchScore,
  calculatePenaltyShootoutScore,
  canManageMatchSheet,
  countAccumulatedFouls,
  isMatchSheetLocked,
  type EventMatch,
  type MatchIncident,
  type MatchWithEvent,
} from "@/lib/matchSheet";

const match: MatchWithEvent = {
  status: "in_progress",
  referee_1_id: "referee-1",
  referee_2_id: "referee-2",
  referee_3_id: "referee-3",
  timekeeper_id: "timekeeper",
  event: { kabupaten_kota_id: "region-1" },
};

const incident = (
  team: MatchIncident["team"],
  incident_type: MatchIncident["incident_type"],
  period: MatchIncident["period"] = "half_1",
): MatchIncident => ({ team, incident_type, period });

describe("digital match sheet domain", () => {
  it("calculates goals, own goals, and penalty goals from incidents", () => {
    expect(
      calculateMatchScore([
        incident("team_a", "goal"),
        incident("team_b", "penalty_goal"),
        incident("team_a", "own_goal"),
        incident("team_b", "yellow_card"),
      ]),
    ).toEqual({ scoreA: 1, scoreB: 2 });
  });

  it("keeps penalty shootout goals separate from the match score", () => {
    const incidents = [
      incident("team_a", "goal", "extra_time_2"),
      incident("team_b", "goal", "penalty_shootout"),
      incident("team_b", "goal", "penalty_shootout"),
    ];
    expect(calculateMatchScore(incidents)).toEqual({ scoreA: 1, scoreB: 0 });
    expect(calculatePenaltyShootoutScore(incidents)).toEqual({ scoreA: 0, scoreB: 2 });
  });

  it("counts accumulated fouls per period and warns at five", () => {
    const incidents = [
      incident("team_a", "foul"),
      incident("team_a", "foul"),
      incident("team_a", "foul"),
      incident("team_a", "foul"),
      incident("team_a", "foul"),
      incident("team_a", "foul"),
      incident("team_b", "foul"),
      incident("team_b", "foul", "half_2"),
    ];

    expect(countAccumulatedFouls(incidents, "half_1")).toEqual({
      foulsA: 6,
      foulsB: 1,
      warningA: true,
      warningB: false,
    });
    expect(countAccumulatedFouls(incidents, "half_2")).toMatchObject({
      foulsA: 0,
      foulsB: 1,
      warningA: false,
      warningB: false,
    });
  });

  it("allows assigned crew and only region-matching kabupaten admins", () => {
    expect(canManageMatchSheet("referee-2", "wasit", match)).toBe(true);
    expect(canManageMatchSheet("someone-else", "wasit", match)).toBe(false);
    expect(canManageMatchSheet("admin-1", "admin_kab_kota", match, "region-1")).toBe(true);
    expect(canManageMatchSheet("admin-2", "admin_kab_kota", match, "region-2")).toBe(false);
    expect(canManageMatchSheet("admin-prov", "admin_provinsi", match)).toBe(true);
  });

  it("locks completed match sheets", () => {
    expect(isMatchSheetLocked({ status: "completed" } satisfies EventMatch)).toBe(true);
    expect(isMatchSheetLocked({ status: "in_progress" })).toBe(false);
  });
});

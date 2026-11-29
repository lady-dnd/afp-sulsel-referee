import { describe, expect, it } from "vitest";
import {
  calculateAssessmentFinalScore,
  getAssessmentFeedback,
  type AssessmentScores,
} from "@/lib/refereeAssessment";

const scores = (value: number): AssessmentScores => ({
  laws_application_score: value,
  positioning_movement_score: value,
  match_control_score: value,
  teamwork_communication_score: value,
});

describe("referee assessment weighted score", () => {
  it("weights LOTG at 30%, positioning and control at 25% each, and teamwork at 20%", () => {
    expect(
      calculateAssessmentFinalScore({
        laws_application_score: 100,
        positioning_movement_score: 80,
        match_control_score: 60,
        teamwork_communication_score: 40,
      }),
    ).toBe(73);
  });

  it("returns the endpoints and rounds the weighted result to two decimals", () => {
    expect(calculateAssessmentFinalScore(scores(0))).toBe(0);
    expect(calculateAssessmentFinalScore(scores(100))).toBe(100);
    expect(
      calculateAssessmentFinalScore({
        laws_application_score: 81,
        positioning_movement_score: 82,
        match_control_score: 83,
        teamwork_communication_score: 84,
      }),
    ).toBe(82.35);
  });

  it("rejects scores outside the 0-100 scale", () => {
    expect(() =>
      calculateAssessmentFinalScore({ ...scores(50), match_control_score: 101 }),
    ).toThrow(RangeError);
  });

  it("provides score-band feedback", () => {
    expect(getAssessmentFeedback(95)).toMatch(/Sangat baik/);
    expect(getAssessmentFeedback(85)).toMatch(/Baik/);
    expect(getAssessmentFeedback(75)).toMatch(/Cukup/);
    expect(getAssessmentFeedback(65)).toMatch(/pembinaan/);
  });
});

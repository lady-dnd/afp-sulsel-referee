import { describe, expect, it } from "vitest";
import {
  calculateAssignmentTotalScore,
  calculateFitnessScore,
  calculateLicenseLevelScore,
  getAssignmentRecommendation,
} from "@/hooks/useSmartAssignment";

describe("fitness-aware referee assignment scoring", () => {
  it("maps AFP license levels proportionally to tournament category", () => {
    expect(calculateLicenseLevelScore("FIFA Futsal", "Liga 1")).toBe(100);
    expect(calculateLicenseLevelScore("Level 1 Nasional", "Liga 2")).toBe(100);
    expect(calculateLicenseLevelScore("Level 2 Provinsi", "Liga 2")).toBe(70);
    expect(calculateLicenseLevelScore("Level 3 Kab/Kota", "Turnamen Lokal")).toBe(100);
    expect(calculateLicenseLevelScore("Level 3 Kab/Kota", "Liga 1")).toBe(10);
  });

  it("maps the four annual fitness clearance states to their specified scores", () => {
    expect(calculateFitnessScore("passed")).toBe(100);
    expect(calculateFitnessScore("stale")).toBe(50);
    expect(calculateFitnessScore("missing")).toBe(40);
    expect(calculateFitnessScore("failed")).toBe(0);
  });

  it("uses the requested 35/25/25/15 total score weights", () => {
    expect(calculateAssignmentTotalScore({
      availabilityScore: 100,
      fitnessScore: 50,
      licenseLevelScore: 80,
      proximityScore: 50,
    })).toBe(75);
  });

  it("locks failed-fitness recommendations to low regardless of total score", () => {
    expect(getAssignmentRecommendation({
      totalScore: 100,
      hasScheduleConflict: false,
      fitnessStatus: "failed",
      licenseActive: true,
    })).toBe("low");
  });
});
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildRefereeAssessmentNotificationMessage,
  calculateAssessmentFinalScore,
  canEditRefereeAssessment,
  type AssessmentScores,
} from "@/lib/refereeAssessment";

const scores = (value: number): AssessmentScores => ({
  laws_application_score: value,
  positioning_movement_score: value,
  match_control_score: value,
  teamwork_communication_score: value,
});

describe("referee assessment publication lock", () => {
  it("calculates the 30/25/25/20 weighted score and enforces the 0-100 bounds", () => {
    expect(
      calculateAssessmentFinalScore({
        laws_application_score: 100,
        positioning_movement_score: 80,
        match_control_score: 60,
        teamwork_communication_score: 40,
      }),
    ).toBe(73);
    expect(calculateAssessmentFinalScore(scores(0))).toBe(0);
    expect(calculateAssessmentFinalScore(scores(100))).toBe(100);
    expect(() => calculateAssessmentFinalScore({ ...scores(70), laws_application_score: -1 })).toThrow(
      RangeError,
    );
    expect(() => calculateAssessmentFinalScore({ ...scores(70), laws_application_score: 101 })).toThrow(
      RangeError,
    );
  });

  it("does not allow a non-admin to resubmit a published assessment as draft", () => {
    expect(canEditRefereeAssessment("published", false)).toBe(false);
    expect(canEditRefereeAssessment("published", true)).toBe(true);
    expect(canEditRefereeAssessment("draft", false)).toBe(true);
  });

  it("formats the in-app evaluation notification with a two-decimal score", () => {
    expect(buildRefereeAssessmentNotificationMessage(87.5)).toBe(
      "Penilai telah menerbitkan evaluasi teknis performa Anda. Skor akhir: 87.50/100.",
    );
  });

  it("keeps leaderboard access aligned across database, server, and evaluator route", () => {
    const root = process.cwd();
    const migration = fs.readFileSync(
      path.join(root, "database/migrations/0020_referee_assessor_grading_enhancements.sql"),
      "utf8",
    );
    const task = fs.readFileSync(path.join(root, "src/server/edge/referee-leaderboard.ts"), "utf8");
    const route = fs.readFileSync(path.join(root, "src/routes/admin.referee-performance.tsx"), "utf8");

    expect(migration).toContain("'evaluator'::public.app_role");
    expect(migration).toContain("public.is_admin_provinsi((SELECT auth.uid()))");
    expect(task).toContain('hasAnyRole(caller, ["admin_provinsi", "evaluator"])');
    expect(route).toContain('requireRole={["evaluator", "admin_provinsi"]}');
  });
});
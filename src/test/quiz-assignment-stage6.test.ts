import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("quiz assignment and examination stage 6", () => {
  it("provides mirrored assignment and attempt migration", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230100000_add_quiz_assignment_attempt_stage6.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230100000_add_quiz_assignment_attempt_stage6.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("supports assignment scopes and server-side attempt scoring", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230100000_add_quiz_assignment_attempt_stage6.sql`, "utf8");
    for (const rpc of [
      "quiz_create_assignment_rpc",
      "quiz_get_assigned_assessments_rpc",
      "quiz_get_assessment_rpc",
      "quiz_save_answer_rpc",
      "quiz_submit_attempt_rpc",
      "quiz_get_attempt_result_rpc",
    ]) expect(migration).toContain(rpc);
    expect(migration).toContain("p_scope NOT IN ('all','afk','license_level','category','individual')");
    expect(migration).toContain("is_correct=true");
  });

  it("does not expose correct answer keys in the assessment payload", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230100000_add_quiz_assignment_attempt_stage6.sql`, "utf8");
    const assessmentSection = migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.quiz_get_assessment_rpc"), migration.indexOf("CREATE OR REPLACE FUNCTION public.quiz_save_answer_rpc"));
    expect(assessmentSection).not.toContain("is_correct");
    expect(assessmentSection).toContain("'options'");
  });

  it("contains admin assignment and referee examination routes", () => {
    const admin = readFileSync(`${root}/src/routes/admin.quiz-assignments.tsx`, "utf8");
    const refereeList = readFileSync(`${root}/src/routes/referee.assessments.tsx`, "utf8");
    const exam = readFileSync(`${root}/src/routes/referee.assessment.$assignmentId.tsx`, "utf8");
    expect(admin).toContain("/admin/quiz-assignments");
    expect(refereeList).toContain("/referee/assessments");
    expect(exam).toContain("useSaveQuizAnswer");
  });
});

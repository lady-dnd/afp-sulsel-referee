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

  it("grants authenticated users table access for the RLS-protected assignment query", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261231200000_repair_quiz_assignment_select_grant.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261231200000_repair_quiz_assignment_select_grant.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).toContain("GRANT SELECT ON public.quiz_assignments TO authenticated;");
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

  it("hardens assignment creation against unpublished packages and empty or unmatched scopes", () => {
    const hardening = readFileSync(`${root}/supabase/migrations/20261230140000_harden_quiz_assignment_scope.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230140000_harden_quiz_assignment_scope.sql`, "utf8");
    expect(hardening).toBe(mirror);
    expect(hardening).toContain("Only published packages can be assigned");
    expect(hardening).toContain("Select at least one AFK");
    expect(hardening).toContain("Select at least one license level");
    expect(hardening).toContain("Select at least one license category");
    expect(hardening).toContain("Select at least one referee");
    expect(hardening).toContain("Assignment scope did not match any active referees");
    expect(hardening).toContain("FOR SHARE");
  });

  it("does not expose correct answer keys in the assessment payload", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230100000_add_quiz_assignment_attempt_stage6.sql`, "utf8");
    const assessmentSection = migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.quiz_get_assessment_rpc"), migration.indexOf("CREATE OR REPLACE FUNCTION public.quiz_save_answer_rpc"));
    expect(assessmentSection).not.toContain("is_correct");
    expect(assessmentSection).toContain("'options'");
  });

  it("shows assessment RPC failures and avoids retrying its attempt-creating query", () => {
    const hook = readFileSync(`${root}/src/hooks/useQuizAssignments.ts`, "utf8");
    const route = readFileSync(`${root}/src/routes/referee.assessment.$assignmentId.tsx`, "utf8");
    expect(hook).toContain("retry: false");
    expect(route).toContain("assessment.error.message");
    expect(route).toContain("Assessment tidak dapat dibuka:");
  });

  it("contains admin assignment and referee examination routes", () => {
    const admin = readFileSync(`${root}/src/routes/admin.quiz-assignments.tsx`, "utf8");
    const manager = readFileSync(`${root}/src/components/quiz/QuizAssignmentManager.tsx`, "utf8");
    const refereeList = readFileSync(`${root}/src/routes/referee.assessments.tsx`, "utf8");
    const exam = readFileSync(`${root}/src/routes/referee.assessment.$assignmentId.tsx`, "utf8");
    expect(admin).toContain("/admin/quiz-assignments");
    expect(manager).toContain("Pilih minimal satu AFK");
    expect(manager).toContain("Pilih minimal satu level lisensi");
    expect(manager).toContain("Pilih minimal satu kategori lisensi");
    expect(manager).toContain("Deadline harus setelah waktu mulai");
    expect(refereeList).toContain("/referee/assessments");
    expect(exam).toContain("useSaveQuizAnswer");
  });
});

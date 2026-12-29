import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("quiz bank and video test stage 2 foundation", () => {
  it("provides mirrored additive assessment tables", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230060000_add_quiz_bank_video_test_stage2.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230060000_add_quiz_bank_video_test_stage2.sql`, "utf8");
    expect(primary).toBe(mirror);

    for (const table of [
      "quiz_categories", "quiz_questions", "quiz_question_options", "quiz_question_media",
      "quiz_question_versions", "video_test_assets", "quiz_packages", "quiz_package_questions",
      "quiz_assignments", "quiz_assignment_participants", "quiz_attempts", "quiz_attempt_answers",
      "quiz_results", "quiz_answer_reviews", "quiz_audit_logs",
    ]) {
      expect(primary).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
    }

    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("uses existing profiles and role authorization", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230060000_add_quiz_bank_video_test_stage2.sql`, "utf8");
    expect(migration).toContain("REFERENCES public.profiles(id)");
    expect(migration).toContain("quiz_is_administrator");
    expect(migration).toContain("super_admin");
    expect(migration).toContain("admin_provinsi");
    expect(migration).toContain("admin_kab_kota");
  });

  it("protects answer keys and stores immutable attempt snapshots", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230060000_add_quiz_bank_video_test_stage2.sql`, "utf8");
    expect(migration).toContain("Quiz answer keys admin only");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.quiz_attempt_answers");
    expect(migration).toContain("question_snapshot jsonb NOT NULL");
    expect(migration).toContain("package_snapshot jsonb NOT NULL");
    expect(migration).toContain("scoring_snapshot jsonb");
  });

  it("supports YouTube and Vimeo video assets and guarded attempt start", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230060000_add_quiz_bank_video_test_stage2.sql`, "utf8");
    expect(migration).toContain("provider IN ('youtube','vimeo')");
    expect(migration).toContain("start_seconds integer NOT NULL DEFAULT 0");
    expect(migration).toContain("end_seconds integer");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.quiz_start_attempt(p_assignment_id uuid)");
  });

  it("protects audit history from direct modification", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230060000_add_quiz_bank_video_test_stage2.sql`, "utf8");
    expect(migration).toContain("Quiz audit readable by admin");
    expect(migration).toContain("quiz_audit_guard");
  });
});

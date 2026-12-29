import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("quiz analytics and profile stage 7", () => {
  it("provides mirrored analytics migration", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230110000_add_quiz_analytics_profile_stage7.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230110000_add_quiz_analytics_profile_stage7.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("provides admin analytics, individual history, and manual review", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230110000_add_quiz_analytics_profile_stage7.sql`, "utf8");
    expect(migration).toContain("quiz_admin_analytics_rpc");
    expect(migration).toContain("quiz_individual_history_rpc");
    expect(migration).toContain("quiz_manual_review_rpc");
    expect(migration).toContain("question_analysis");
  });

  it("contains analytics route and profile education component", () => {
    const route = readFileSync(`${root}/src/routes/admin.quiz-results.tsx`, "utf8");
    expect(route).toContain("Hasil &amp; Analisis");
    expect(route).toContain("question_analysis");
    const component = readFileSync(`${root}/src/components/quiz/QuizRefereeEducation.tsx`, "utf8");
    expect(component).toContain("Pendidikan &amp; Evaluasi");
    expect(component).toContain("Riwayat asesmen");
  });
});

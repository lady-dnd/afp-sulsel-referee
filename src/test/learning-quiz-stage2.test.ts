import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("learning quiz stage 2", () => {
  it("provides mirrored additive quiz tables and secure RPC functions", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230030000_add_learning_quiz_stage2.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230030000_add_learning_quiz_stage2.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).toContain("CREATE TABLE IF NOT EXISTS public.learning_quizzes");
    expect(primary).toContain("CREATE TABLE IF NOT EXISTS public.learning_quiz_questions");
    expect(primary).toContain("CREATE TABLE IF NOT EXISTS public.learning_quiz_attempts");
    expect(primary).toContain("submit_learning_quiz_rpc");
    expect(primary).toContain("get_learning_quiz_rpc");
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("does not expose correct answers through the published question row policy", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230030000_add_learning_quiz_stage2.sql`, "utf8");
    expect(migration).not.toContain("Published quiz questions readable by authenticated users");
    expect(migration).toContain("'correct_answer',");
  });

  it("includes referee attempt UI and admin bank-soal route", () => {
    const referee = readFileSync(`${root}/src/routes/referee.quiz.$id.tsx`, "utf8");
    const admin = readFileSync(`${root}/src/routes/admin.learning-quizzes.tsx`, "utf8");
    expect(referee).toContain("Memproses...");
    expect(referee).toContain("Jawaban benar");
    expect(admin).toContain("Bank Soal");
    expect(admin).toContain("Video Test");
  });
});

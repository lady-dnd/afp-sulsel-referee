import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("quiz package builder stage 5", () => {
  it("provides mirrored package builder migration", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230090000_add_quiz_package_builder_stage5.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230090000_add_quiz_package_builder_stage5.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("creates, updates, composes, publishes and archives packages", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230090000_add_quiz_package_builder_stage5.sql`, "utf8");
    for (const rpc of [
      "quiz_create_package_rpc",
      "quiz_update_package_rpc",
      "quiz_set_package_questions_rpc",
      "quiz_publish_package_rpc",
      "quiz_archive_package_rpc",
    ]) expect(migration).toContain(rpc);
  });

  it("grants least-privilege reads and validates package contents", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230090000_add_quiz_package_builder_stage5.sql`, "utf8");
    expect(migration).toContain("GRANT SELECT ON public.quiz_questions");
    expect(migration).toContain("Only published questions can be added to a package");
    expect(migration).toContain("Question sport must match package sport");
    expect(migration).toContain("Package must contain at least one published question");
  });

  it("requires both LOTG and Video Test content before publishing a combined package", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230150000_require_mixed_quiz_package.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230150000_require_mixed_quiz_package.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).toContain("question_type <> 'video_test'");
    expect(primary).toContain("question_type = 'video_test'");
    expect(primary).toContain("Package must contain at least one published LOTG question");
    expect(primary).toContain("Package must contain at least one published Video Test question");
  });

  it("preflights mixed package contents and maps database errors to readable messages", () => {
    const hook = readFileSync(`${root}/src/hooks/useQuizPackages.ts`, "utf8");
    expect(hook).toContain("formatQuizPackageRpcError");
    expect(hook).toContain("lotgCount");
    expect(hook).toContain("videoCount");
    expect(hook).toContain("Paket kuis harus memiliki minimal satu soal LOTG published dan satu Video Test published.");
  });

  it("contains package builder route and LOTG/Video distribution controls", () => {
    const component = readFileSync(`${root}/src/components/quiz/QuizPackageBuilder.tsx`, "utf8");
    const route = readFileSync(`${root}/src/routes/admin.quiz-packages.tsx`, "utf8");
    expect(component).toContain("Susun Paket Kuis");
    expect(component).toContain("LOTG");
    expect(component).toContain("Video");
    expect(component).toContain("Acak urutan soal");
    expect(route).toContain("/admin/quiz-packages");
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("LOTG quiz bank stage 3", () => {
  it("provides mirrored Stage 3 administration migration", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230070000_add_quiz_lotg_bank_stage3.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230070000_add_quiz_lotg_bank_stage3.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("contains CRUD, duplicate, publish, archive, and bulk import RPCs", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230070000_add_quiz_lotg_bank_stage3.sql`, "utf8");
    for (const rpc of [
      "quiz_create_question_rpc",
      "quiz_update_question_rpc",
      "quiz_duplicate_question_rpc",
      "quiz_publish_question_rpc",
      "quiz_archive_question_rpc",
      "quiz_bulk_import_questions_rpc",
    ]) expect(migration).toContain(rpc);
  });

  it("preserves published versions and validates scoring options", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230070000_add_quiz_lotg_bank_stage3.sql`, "utf8");
    expect(migration).toContain("quiz_question_versions");
    expect(migration).toContain("Single select requires exactly one correct option");
    expect(migration).toContain("Multiple select requires at least one correct option");
  });

  it("contains searchable LOTG bank UI and CSV import", () => {
    const component = readFileSync(`${root}/src/components/quiz/LotgQuestionBank.tsx`, "utf8");
    expect(component).toContain("Bank Soal LOTG");
    expect(component).toContain("Impor CSV");
    expect(component).toContain("Cari kode, judul, isi");
    expect(component).toContain("Duplikat");
  });
});

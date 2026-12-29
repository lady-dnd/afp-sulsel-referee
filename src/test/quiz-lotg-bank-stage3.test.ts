import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import Papa from "papaparse";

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
    expect(component).toContain('updateFilter("category"');
    expect(component).toContain('updateFilter("questionType"');
  });

  it("provides 48 import-ready futsal questions balanced across four difficulty levels", () => {
    const csv = readFileSync(`${root}/database/seeds/quiz_lotg_futsal_questions.csv`, "utf8");
    const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: "greedy" });

    expect(parsed.errors).toEqual([]);
    expect(parsed.data).toHaveLength(48);
    expect(new Set(parsed.data.map((row) => row.code)).size).toBe(48);
    expect(parsed.data.every((row) => row.sport === "futsal" && row.question_type === "single_select")).toBe(true);
    expect(parsed.data.every((row) => row.is_subjective === "false")).toBe(true);

    for (const difficulty of ["easy", "medium", "hard", "expert"]) {
      const questions = parsed.data.filter((row) => row.difficulty === difficulty);
      expect(questions).toHaveLength(12);
      for (const question of questions) {
        const options = JSON.parse(question.options) as Array<{ is_correct: boolean }>;
        expect(options).toHaveLength(4);
        expect(options.filter((option) => option.is_correct)).toHaveLength(1);
      }
    }
  });
});

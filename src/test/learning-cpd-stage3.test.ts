import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("learning course and CPD stage 3", () => {
  it("provides mirrored additive course and CPD tables", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230040000_add_learning_courses_cpd_stage3.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230040000_add_learning_courses_cpd_stage3.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).toContain("CREATE TABLE IF NOT EXISTS public.learning_courses");
    expect(primary).toContain("CREATE TABLE IF NOT EXISTS public.learning_course_items");
    expect(primary).toContain("CREATE TABLE IF NOT EXISTS public.learning_course_completions");
    expect(primary).toContain("CREATE TABLE IF NOT EXISTS public.learning_cpd_entries");
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("grants CPD only through guarded course and offline RPCs", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230040000_add_learning_courses_cpd_stage3.sql`, "utf8");
    expect(migration).toContain("complete_learning_course_rpc");
    expect(migration).toContain("add_offline_cpd_rpc");
    expect(migration).toContain("SET search_path = public");
    expect(migration).toContain("Hanya Admin yang dapat mencatat CPD luring");
  });

  it("contains referee transcript and admin course/CPD routes", () => {
    const referee = readFileSync(`${root}/src/routes/referee.cpd.tsx`, "utf8");
    const admin = readFileSync(`${root}/src/routes/admin.cpd.tsx`, "utf8");
    expect(referee).toContain("Kursus Aktif");
    expect(referee).toContain("Riwayat CPD");
    expect(admin).toContain("Catat CPD Luring");
    expect(admin).toContain("Susun Item Kursus");
  });
});

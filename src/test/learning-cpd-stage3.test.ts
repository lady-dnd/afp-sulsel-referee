import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("offline course and CPD stage 3", () => {
  it("provides mirrored additive offline course and CPD tables", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230040000_add_learning_courses_cpd_stage3.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230040000_add_learning_courses_cpd_stage3.sql`, "utf8");
    expect(primary).toBe(mirror);
    for (const table of ["course_packages","course_modules","course_sessions","course_participants","referee_cpd_records","cpd_evidence","cpd_audit_logs"]) {
      expect(primary).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
    }
    expect(primary).toContain("REFERENCES public.profiles(id)");
    expect(primary).toContain("CONSTRAINT course_participants_unique UNIQUE (session_id,referee_id)");
    expect(primary).toContain("CONSTRAINT referee_cpd_participant_unique UNIQUE (participant_id)");
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("uses guarded admin RPCs, audit, summary, and private evidence storage", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230085638_repair_learning_courses_cpd_stage3.sql`, "utf8");
    expect(migration).toContain("cpd_is_administrator");
    expect(migration).toContain("cpd_create_record");
    expect(migration).toContain("cpd_verify_record");
    expect(migration).toContain("cpd_audit_guard");
    expect(migration).toContain("CREATE OR REPLACE VIEW public.referee_cpd_summary");
    expect(migration).toContain("SUM(duration_minutes) FILTER (WHERE status='approved')");
    expect(migration).toContain("public.cpd_is_administrator(auth.uid())");
    expect(migration).toContain("'cpd-evidence','cpd-evidence',false");
  });

  it("contains offline admin and referee CPD routes", () => {
    const referee = readFileSync(`${root}/src/components/cpd/CpdRefereeHistory.tsx`, "utf8");
    const admin = readFileSync(`${root}/src/components/cpd/CpdAdminWorkspace.tsx`, "utf8");
    expect(referee).toContain("Pendidikan &amp; CPD");
    expect(referee).toContain("Riwayat CPD");
    expect(admin).toContain("Dashboard CPD");
    expect(admin).toContain("Catatan CPD Luring");
  });
});

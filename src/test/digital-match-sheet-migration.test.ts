import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const migration = fs.readFileSync(
  path.join(process.cwd(), "database/migrations/0016_digital_match_sheet.sql"),
  "utf8",
);

describe("digital match sheet migration preflight and finalization", () => {
  it("checks enum existence before validating its labels", () => {
    expect(migration).toContain("IF to_regtype('public.match_status') IS NOT NULL THEN");
    expect(migration).toContain("IF to_regtype('public.match_period') IS NOT NULL THEN");
    expect(migration).toContain("IF to_regtype('public.incident_type') IS NOT NULL THEN");

    const preTypeCreation = migration.slice(0, migration.indexOf("CREATE TYPE public.match_status"));
    expect(preTypeCreation).not.toContain("'public.match_status'::regtype");
    expect(preTypeCreation).not.toContain("'public.match_period'::regtype");
    expect(preTypeCreation).not.toContain("'public.incident_type'::regtype");
  });

  it("sets the finalization actor before the score aggregation query", () => {
    const functionStart = migration.indexOf("CREATE OR REPLACE FUNCTION public.finalize_digital_match_sheet(");
    const setActor = migration.indexOf(
      "PERFORM pg_catalog.set_config('app.match_sheet_finalize_actor', _actor_id::text, true);",
      functionStart,
    );
    const scoreAggregation = migration.indexOf("COALESCE(sum(CASE", setActor);

    expect(setActor).toBeGreaterThan(functionStart);
    expect(scoreAggregation).toBeGreaterThan(setActor);
    expect(migration.slice(setActor, migration.indexOf(";", setActor) + 1)).not.toContain("SELECT");
  });

  it("defines the finalizer as a locked-down security definer", () => {
    const functionStart = migration.indexOf("CREATE OR REPLACE FUNCTION public.finalize_digital_match_sheet(");
    const functionEnd = migration.indexOf("$$;", functionStart);
    const finalizer = migration.slice(functionStart, functionEnd);

    expect(finalizer).toContain("SECURITY DEFINER");
    expect(finalizer).toContain("SET search_path = ''");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.finalize_digital_match_sheet(uuid, uuid, text) FROM PUBLIC, anon, authenticated;");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.finalize_digital_match_sheet(uuid, uuid, text) TO service_role;");
  });

  it("locks finalized matches and incidents from every role", () => {
    expect(migration).toContain(
      "IF OLD.status IN ('completed', 'abandoned') OR OLD.status_code = 'completed' THEN",
    );
    expect(migration).toContain(
      "IF match_row.status IN ('completed', 'abandoned') OR match_row.status_code = 'completed' THEN",
    );
    expect(migration).not.toContain(
      "IF (OLD.status IN ('completed', 'abandoned') OR OLD.status_code = 'completed')\n    AND NOT public.is_admin_provinsi",
    );
  });

  it("enforces the timeout quota on insert and update without matching the current row", () => {
    expect(migration).toContain("IF NEW.incident_type_code = 'timeout' THEN");
    expect(migration).toContain("AND existing.id <> NEW.id");
    expect(migration).not.toContain("IF TG_OP = 'INSERT' AND NEW.incident_type_code = 'timeout' THEN");
  });

  it("covers the complete match crew and rerunnable team constraint", () => {
    for (const column of [
      "referee_1_id",
      "referee_2_id",
      "referee_3_id",
      "timekeeper_id",
      "match_commissioner_id",
    ]) {
      expect(migration).toContain(column);
    }
    expect(migration).toContain("DROP CONSTRAINT IF EXISTS match_incidents_team_code_check");
    expect(migration.indexOf("DROP CONSTRAINT IF EXISTS match_incidents_team_code_check")).toBeLessThan(
      migration.indexOf("ADD CONSTRAINT match_incidents_team_code_check"),
    );
    expect(migration).toContain("existing incident minutes exceed their mapped period");
  });
});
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
});
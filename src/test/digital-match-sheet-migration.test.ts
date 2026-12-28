import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const migration = fs.readFileSync(
  path.join(process.cwd(), "database/migrations/0016_digital_match_sheet.sql"),
  "utf8",
);
const integrityMigration = fs.readFileSync(
  path.join(process.cwd(), "database/migrations/0063_match_incident_integrity_and_referee_dsp.sql"),
  "utf8",
);
const matchSheetApprovalMigration = fs.readFileSync(
  path.join(process.cwd(), "database/migrations/20261229140000_match_sheet_referee_approvals.sql"),
  "utf8",
);
const matchSheetApprovalSupabaseMigration = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261229140000_match_sheet_referee_approvals.sql"),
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

  it("protects settled fines and keeps accumulated red-card identity linked", () => {
    expect(integrityMigration).toContain("SETTLED_CARD_FINE_CANNOT_BE_DELETED");
    expect(integrityMigration).toContain("SETTLED_CARD_FINE_IDENTITY_CANNOT_BE_CHANGED");
    expect(integrityMigration).toContain("NEW.player_id, NEW.team_id");
    expect(integrityMigration).toContain("sync_card_fine_after_incident_update");
  });

  it("recalculates deletes and extra-time fouls and limits pre-match incident insertion", () => {
    expect(integrityMigration).toContain("AFTER INSERT OR UPDATE OR DELETE ON public.match_incidents");
    expect(integrityMigration).toContain("fouls_a_extra_time_2 = totals.fouls_a_extra_time_2");
    expect(integrityMigration).toContain("MATCH_NOT_IN_PROGRESS");
    expect(integrityMigration).toContain("Assigned crew and regional admins can delete incidents");
    expect(integrityMigration).toContain("Match crew and administrators can update lineups");
  });

  it("requires both assigned referees to approve the same immutable summary before issuing a QR document", () => {
    expect(matchSheetApprovalMigration).toBe(matchSheetApprovalSupabaseMigration);
    expect(matchSheetApprovalMigration.startsWith("BEGIN;")).toBe(true);
    expect(matchSheetApprovalMigration.trimEnd().endsWith("COMMIT;")).toBe(true);
    expect(matchSheetApprovalMigration).toContain("ALTER TABLE public.match_sheet_referee_approvals ENABLE ROW LEVEL SECURITY;");
    expect(matchSheetApprovalMigration).toContain("REVOKE ALL ON TABLE public.match_sheet_referee_approvals FROM PUBLIC, anon, authenticated;");
    expect(matchSheetApprovalMigration).toContain("v_actor = v_match.referee_1_id");
    expect(matchSheetApprovalMigration).toContain("v_actor = v_match.referee_2_id");
    expect(matchSheetApprovalMigration).toContain("v_actor IS NOT DISTINCT FROM v_match.referee_1_id");
    expect(matchSheetApprovalMigration).toContain("v_actor IS NOT DISTINCT FROM v_match.referee_2_id");
    expect(matchSheetApprovalMigration).toContain("BOTH_REFEREES_REQUIRED");
    expect(matchSheetApprovalMigration).toContain("REFEREE_NAME_NOT_AVAILABLE");
    expect(matchSheetApprovalMigration).toContain("public.has_role(v_actor, 'wasit'::public.app_role)");
    expect(matchSheetApprovalMigration).toContain("v_approval_count = 2 AND v_role_count = 2 AND v_hash_count = 1");
    expect(matchSheetApprovalMigration).toContain("'digital_match_sheet'");
    expect(matchSheetApprovalMigration).toContain("extensions.gen_random_bytes(32)");
    expect(matchSheetApprovalMigration).toContain("extensions.digest(pg_catalog.convert_to(v_document.snapshot::text, 'UTF8'), 'sha256')");
    expect(matchSheetApprovalMigration).toContain("GRANT EXECUTE ON FUNCTION public.verify_match_sheet_document(text) TO anon, authenticated;");
    expect(matchSheetApprovalMigration).not.toContain("match_incidents");
  });
});
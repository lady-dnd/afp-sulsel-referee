import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  "supabase/migrations/20261202114221_d809def2-41d3-4501-b510-059b88cf2369.sql",
  "utf8",
);
const organizationMigration = readFileSync(
  "supabase/migrations/0049_organization_competition_discovery_safe_reads.sql",
  "utf8",
);

describe("event read security", () => {
  it("removes anonymous full-row access", () => {
    expect(migration).toContain('DROP POLICY "Everyone can view events"');
    expect(migration).toContain("ON public.events FOR SELECT TO authenticated");
    expect(migration).toContain("REVOKE SELECT ON public.events FROM anon");
    expect(migration).not.toMatch(/USING\s*\(\s*true\s*\)/i);
  });

  it("scopes reads to owners, organizers, regional admins and assigned referees", () => {
    expect(migration).toContain("created_by = auth.uid()");
    expect(migration).toContain("organizer_user_id = auth.uid()");
    expect(migration).toContain("public.is_admin_provinsi(auth.uid())");
    expect(migration).toMatch(/public\.is_admin_kab_kota\(auth\.uid\(\)\)\s+AND kabupaten_kota_id = public\.get_user_kabupaten_kota\(auth\.uid\(\)\)/);
    expect(migration).toContain("a.referee_id = auth.uid()");
    expect(migration).toContain("a.deleted_at IS NULL");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.can_read_assigned_event(uuid) FROM PUBLIC, anon");
  });

  it("provides organization discovery without private event fields", () => {
    expect(organizationMigration).toContain("CREATE OR REPLACE FUNCTION public.get_organization_competitions_rpc");
    expect(organizationMigration).toContain("CREATE OR REPLACE FUNCTION public.get_organization_competition_detail_rpc");
    expect(organizationMigration).toContain("event_row.status = 'DISETUJUI'");
    expect(organizationMigration).toContain("event_row.status IN ('DISETUJUI', 'SELESAI')");
    expect(organizationMigration).not.toMatch(/recommendation_token|applicant_phone|applicant_email|document_path|e\.\*/i);
    expect(organizationMigration).toContain("REVOKE ALL ON FUNCTION public.get_organization_competitions_rpc(text, uuid) FROM PUBLIC, anon");
    expect(organizationMigration).toContain("GRANT EXECUTE ON FUNCTION public.get_organization_competitions_rpc(text, uuid) TO authenticated");
  });

  it("blocks event-team inserts unless the event is approved", () => {
    expect(organizationMigration).toContain("prevent_unapproved_tournament_entry");
    expect(organizationMigration).toContain("v_event_status IS DISTINCT FROM 'DISETUJUI'");
  });

  it("returns exactly the safe calendar fields without contacts or recommendation tokens", () => {
    const publicFunction = migration.split("CREATE FUNCTION public.get_public_events()")[1];
    expect(publicFunction).toBeDefined();
    const columns = publicFunction?.match(/RETURNS TABLE \(([\s\S]*?)\)\s*LANGUAGE/)?.[1]
      ?.split(",").map((column) => column.trim().split(/\s+/)[0]);
    expect(columns).toEqual([
      "id", "name", "date", "start_date", "end_date", "location",
      "category", "status", "kabupaten_kota_id", "kabupaten_kota_name",
    ]);
    expect(publicFunction).not.toMatch(/recommendation_token|applicant_phone|applicant_email|e\.\*/);
    expect(publicFunction).toContain("e.deleted_at IS NULL");
    expect(publicFunction).toContain("SET search_path = ''");
    expect(publicFunction).toContain("TO anon, authenticated, service_role");
  });
});
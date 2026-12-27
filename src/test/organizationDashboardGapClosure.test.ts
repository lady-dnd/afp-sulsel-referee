import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const migration = readFileSync(`${root}/database/migrations/0031_organization_gap_closure.sql`, "utf8");
const registerTeamRoute = readFileSync(`${root}/src/routes/events.$id.register-team.tsx`, "utf8");
const playersHook = readFileSync(`${root}/src/hooks/usePlayers.ts`, "utf8");
const profileRoute = readFileSync(`${root}/src/routes/profile.index.tsx`, "utf8");
const dashboard = readFileSync(`${root}/src/components/organization/OrganizationManagerDashboard.tsx`, "utf8");
const squadHook = readFileSync(`${root}/src/hooks/useOrganizationSquad.ts`, "utf8");

describe("organization dashboard gap closure", () => {
  it("allows organization managers to register tournament teams", () => {
    expect(registerTeamRoute).toContain('"manajer_klub"');
    expect(registerTeamRoute).toContain('"official_sekolah"');
  });

  it("invalidates organization squad and summary after player registration and review", () => {
    expect(playersHook).toContain('["organization-squad"]');
    expect(playersHook).toContain('["my-organization-summary"]');
  });

  it("allows active club managers to affiliate pending clubs", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.affiliate_player_to_club_rpc");
    expect(migration).toContain("AND manager.is_active = true");
    expect(migration).not.toContain("AND club.is_verified = true");
  });

  it("renders separate organization profiles for club and school roles", () => {
    expect(profileRoute).toContain("ManajerKlubProfileView");
    expect(profileRoute).toContain("OfficialSekolahProfileView");
    expect(profileRoute).toContain('case "manajer_klub"');
    expect(profileRoute).toContain('case "official_sekolah"');
  });

  it("provides organization team history RPC", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.get_my_organization_teams_rpc");
    expect(migration).toContain("roster_count bigint");
  });

  it("shows pending and rejected squad members for unverified organizations", () => {
    expect(dashboard).toContain("useOrganizationSquad(entityType, entity?.entity_id, true)");
    expect(squadHook).toContain("includeUnverified = false");
    expect(squadHook).not.toContain("entity.is_verified,");
  });

  it("redirects to the other organization entity and protects approved-team review", () => {
    expect(dashboard).toContain("otherEntity.entity_type === \"school\" ? \"/school-dashboard\" : \"/club-dashboard\"");
    expect(dashboard).toContain("Lihat Roster & Berkas");
  });

  it("validates club region and uses safe player photos", () => {
    expect(registerTeamRoute).toContain("selectedEntityRegionId");
    expect(registerTeamRoute).toContain("kabupaten_kota_id: entity.kabupaten_kota_id");
    expect(dashboard).toContain("createPlayerPhotoSignedUrl");
    expect(dashboard).toContain("/api/public/players/${player.barcode_value}/photo");
  });

  it("uses no prohibited extract syntax and region table", () => {
    expect(migration).not.toContain("pg_catalog.extract");
    expect(migration).not.toContain("public.regencies");
  });
});

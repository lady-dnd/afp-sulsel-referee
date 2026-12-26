import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const migration = readFileSync(`${root}/database/migrations/0058_tournament_official_directory.sql`, "utf8");
const dashboard = readFileSync(`${root}/src/components/organization/OrganizationManagerDashboard.tsx`, "utf8");
const registration = readFileSync(`${root}/src/routes/events.$id.register-team.tsx`, "utf8");
const teamPage = readFileSync(`${root}/src/routes/events.$id.team.$teamId.tsx`, "utf8");

describe("tournament official directory", () => {
  it("creates a private NIK-keyed official directory and organization affiliations", () => {
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.tournament_official_directory");
    expect(migration).toContain("uq_tournament_official_directory_nik");
    expect(migration).toContain("nik varchar(16) NOT NULL CHECK (nik ~ '^[0-9]{16}$')");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.organization_official_affiliations");
  });

  it("prevents duplicate identity across player and official modules", () => {
    expect(migration).toContain("prevent_official_player_nik_conflict");
    expect(migration).toContain("prevent_player_official_nik_conflict");
  });

  it("requires the team head coach and manager in assignment RPC", () => {
    expect(migration).toContain("save_manager_tournament_official_assignments_rpc");
    expect(migration).toContain("Exactly one head coach and one team manager are required");
    expect(migration).toContain("An official is not affiliated with this organization and role");
  });

  it("exposes official directory controls in school and club dashboards", () => {
    expect(dashboard).toContain('TabsTrigger value="officials"');
    expect(dashboard).toContain("Daftar Ofisial");
    expect(dashboard).toContain("16 digit NIK");
    expect(dashboard).toContain("Pelatih Kepala");
    expect(dashboard).toContain("Manajer Tim");
  });

  it("uses dropdown directory assignment in registration and team management", () => {
    expect(registration).toContain("selectOrganizationOfficial");
    expect(registration).toContain("dari daftar organisasi");
    expect(teamPage).toContain("useOrganizationOfficials");
    expect(teamPage).toContain("Pilih dari daftar ofisial organisasi");
  });
});

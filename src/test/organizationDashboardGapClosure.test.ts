import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const migration = readFileSync(`${root}/database/migrations/0031_organization_gap_closure.sql`, "utf8");
const registerTeamRoute = readFileSync(`${root}/src/routes/events.$id.register-team.tsx`, "utf8");
const playersHook = readFileSync(`${root}/src/hooks/usePlayers.ts`, "utf8");
const profileRoute = readFileSync(`${root}/src/routes/profile.index.tsx`, "utf8");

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

  it("uses no prohibited extract syntax and region table", () => {
    expect(migration).not.toContain("pg_catalog.extract");
    expect(migration).not.toContain("public.regencies");
  });
});

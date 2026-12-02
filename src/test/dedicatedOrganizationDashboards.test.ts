import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getDefaultRouteByRole } from "@/lib/routeUtils";

const root = process.cwd();
const read = (file: string) => readFileSync(`${root}/${file}`, "utf8");
const schoolRoute = read("src/routes/school-dashboard.tsx");
const clubRoute = read("src/routes/club-dashboard.tsx");
const legacyRoute = read("src/routes/my-organization.tsx");
const migration = read("database/migrations/0032_fix_organization_rls_recursion_and_rpc.sql");

describe("dedicated organization dashboards", () => {
  it("routes managers to role-specific dashboards", () => {
    expect(getDefaultRouteByRole("official_sekolah", false)).toBe("/school-dashboard");
    expect(getDefaultRouteByRole("manajer_klub", false)).toBe("/club-dashboard");
  });

  it("protects the school dashboard and provides NPSN onboarding", () => {
    expect(schoolRoute).toContain('requireRole="official_sekolah"');
    expect(schoolRoute).toContain("requireProfileComplete");
    expect(schoolRoute).toContain('entityType="school"');
    expect(read("src/components/organization/OrganizationManagerDashboard.tsx")).toContain(
      "searchSchoolsSulsel",
    );
  });

  it("protects the club dashboard and provides direct club onboarding", () => {
      expect(clubRoute).toContain('requireRole="manajer_klub"');
    expect(clubRoute).toContain("requireProfileComplete");
    expect(clubRoute).toContain('entityType="club"');
    expect(read("src/components/organization/OrganizationManagerDashboard.tsx")).toContain(
      "Daftarkan Klub Resmi",
    );
  });

  it("redirects the legacy organization route by role", () => {
    expect(legacyRoute).toContain('navigate("/school-dashboard", { replace: true })');
    expect(legacyRoute).toContain('navigate("/club-dashboard", { replace: true })');
  });

  it("contains recursion helpers with locked-down search paths and no prohibited extract syntax", () => {
    expect(migration).toContain("public.is_school_manager(_school_id uuid)");
    expect(migration).toContain("public.is_club_manager(_club_id uuid)");
    expect(migration).toContain("IF caller IS NULL THEN");
    expect(migration).toContain("SET search_path = ''");
    expect(migration).not.toContain("pg_catalog.extract");
    expect(migration).not.toMatch(/_user_id\s+uuid/i);
  });
});

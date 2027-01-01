import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const enumMigration = readFileSync(resolve(process.cwd(), "database/migrations/0078_add_coach_observer_player_app_roles.sql"), "utf8");
const foundationMigration = readFileSync(resolve(process.cwd(), "database/migrations/0079_add_coach_observer_player_role_foundation.sql"), "utf8");
const profileCompletion = readFileSync(resolve(process.cwd(), "src/routes/profile.complete.tsx"), "utf8");
const signup = readFileSync(resolve(process.cwd(), "src/routes/signup.tsx"), "utf8");

describe("coach, observer, and player role foundation", () => {
  it("adds all three app_role values", () => {
    expect(enumMigration).toContain("'pelatih'");
    expect(enumMigration).toContain("'pemantau'");
    expect(enumMigration).toContain("'pemain'");
  });

  it("limits observer approval to provincial and super admins", () => {
    expect(foundationMigration).toContain("target.requested_role");
    expect(foundationMigration).toContain("FORBIDDEN_OBSERVER_APPROVAL");
  });

  it("adds login links and unique partial indexes for players and coaches", () => {
    expect(foundationMigration).toContain("ADD COLUMN IF NOT EXISTS user_id uuid");
    expect(foundationMigration).toContain("players_user_id_unique_idx");
    expect(foundationMigration).toContain("tournament_official_directory_user_id_unique_idx");
  });

  it("returns only the signed-in coach's official license through a server task", () => {
    const authorization = readFileSync(resolve(process.cwd(), "src/server/edge/_shared/authorization.ts"), "utf8");
    const licenseTask = readFileSync(resolve(process.cwd(), "src/server/edge/get-own-coach-license.ts"), "utf8");
    const coachDashboard = readFileSync(resolve(process.cwd(), "src/routes/coach-dashboard.tsx"), "utf8");
    expect(authorization).toContain('role === "pelatih"');
    expect(licenseTask).toContain('hasAnyRole(caller, ["pelatih"])');
    expect(licenseTask).toContain('.eq("user_id", caller.user.id)');
    expect(licenseTask).not.toContain('req.json(');
    expect(coachDashboard).toContain("coachLicenseQuery.data?.license_type");
    expect(coachDashboard).toContain("coachLicenseQuery.data?.license_number");
  });

  it("includes role labels and all three default routes", () => {
    const roleLabels = readFileSync(resolve(process.cwd(), "src/lib/roleLabels.ts"), "utf8");
    expect(roleLabels).toContain('pelatih: "Pelatih Futsal"');
    expect(roleLabels).toContain('pemantau: "Pemantau & Pengawas Pertandingan"');
    expect(roleLabels).toContain('pemain: "Pemain Futsal"');
    expect(roleLabels).toContain('return "/coach-dashboard"');
    expect(roleLabels).toContain('return "/observer-dashboard"');
    expect(roleLabels).toContain('return "/player-dashboard"');
  });

  it("keeps coach and player signup independent from organization selection", () => {
    expect(profileCompletion).toContain('activeRole === "pelatih" || activeRole === "pemain"');
    expect(profileCompletion).toContain("Penautan klub atau sekolah dilakukan dari workspace");
    expect(signup).toContain("Anda dapat mendaftar tanpa organisasi");
  });

  it("links coach and player accounts to dedicated post-approval workspaces", () => {
    const routeUtils = readFileSync(resolve(process.cwd(), "src/lib/routeUtils.ts"), "utf8");
    expect(routeUtils).toContain('case "pelatih"');
    expect(routeUtils).toContain('return "/coach-dashboard"');
    expect(routeUtils).toContain('case "pemain"');
    expect(routeUtils).toContain('return "/player-dashboard"');
  });

  it("uses the requested coach license levels in a select control", () => {
    for (const license of ["Nasional", "AFC Level 1", "AFC Level 2", "AFC Level 3"]) {
      expect(profileCompletion).toContain(`"${license}"`);
    }
    expect(profileCompletion).toContain('<SelectTrigger id="coach-license-level"');
  });
});

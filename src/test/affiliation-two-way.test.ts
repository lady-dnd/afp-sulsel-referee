import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migration = readFileSync(resolve(process.cwd(), "database/migrations/0080_affiliation_requests_two_way.sql"), "utf8");
const profileComplete = readFileSync(resolve(process.cwd(), "src/routes/profile.complete.tsx"), "utf8");
const coachDashboard = readFileSync(resolve(process.cwd(), "src/routes/coach-dashboard.tsx"), "utf8");
const playerDashboard = readFileSync(resolve(process.cwd(), "src/routes/player-dashboard.tsx"), "utf8");

describe("two-way coach and player affiliation workflow", () => {
  it("supports both subject and organization initiation", () => {
    expect(migration).toContain("initiated_by text NOT NULL CHECK (initiated_by IN ('subject', 'organization'))");
    expect(migration).toContain("create_affiliation_request_rpc");
    expect(migration).toContain("create_affiliation_invitation_rpc");
  });

  it("requires approval for player and coach organization links", () => {
    expect(migration).toContain("status = p_decision");
    expect(migration).toContain("IF v_request.status IS DISTINCT FROM 'pending'");
    expect(migration).toContain("FORBIDDEN_AFFILIATION_RESPONSE");
  });

  it("keeps coach and player signup independent from organizations", () => {
    expect(profileComplete).toContain("Penautan klub atau sekolah dilakukan dari workspace");
  });

  it("defines dedicated coach and player workspace surfaces", () => {
    expect(coachDashboard).toContain("Afiliasi Aktif");
    expect(playerDashboard).toContain("Klub Aktif");
    expect(playerDashboard).toContain("Sekolah Aktif");
  });

  it("shows organization details, supports cross-region discovery, and allows cancellation", () => {
    expect(coachDashboard).toContain("useVerifiedClubs()");
    expect(coachDashboard).toContain("useVerifiedSchools()");
    expect(coachDashboard).toContain("Catatan:");
    expect(coachDashboard).toContain('decision: "cancelled"');
  });
});

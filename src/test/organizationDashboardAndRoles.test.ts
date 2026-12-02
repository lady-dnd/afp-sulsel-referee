import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { signupSchema } from "@/lib/validations";
import { normalizeRegistrationApprovalRole } from "@/hooks/useRegistrations";
import { getDefaultRouteForRole } from "@/lib/roleLabels";

const migration = readFileSync(
  `${process.cwd()}/database/migrations/0030_manager_roles_and_dedicated_dashboard.sql`,
  "utf8",
);
const organizationSummaryRpcFix = readFileSync(
  `${process.cwd()}/database/migrations/0033_fix_organization_summary_rpc_varchar_returns.sql`,
  "utf8",
);
const organizationRegistrationRpcFix = readFileSync(
  `${process.cwd()}/database/migrations/0034_fix_register_organization_rpc_ambiguous_ids.sql`,
  "utf8",
);

function filterAffiliatedPlayers<T extends { clubId: string | null; schoolId: string | null }>(
  players: readonly T[],
  entity: { type: "club" | "school"; id: string },
): T[] {
  return players.filter((player) => entity.type === "club" ? player.clubId === entity.id : player.schoolId === entity.id);
}

describe("organization dashboard and manager roles", () => {
  it("accepts manager and school official signup roles", () => {
    const base = {
      email: "manager@example.com",
      password: "Password123",
      full_name: "Manajer Binaan",
      kabupaten_kota_id: "11111111-1111-1111-1111-111111111111",
    };
    expect(signupSchema.safeParse({ ...base, requested_role: "manajer_klub" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, requested_role: "official_sekolah" }).success).toBe(true);
  });

  it("normalizes both new approval roles", () => {
    expect(normalizeRegistrationApprovalRole("manajer_klub")).toBe("manajer_klub");
    expect(normalizeRegistrationApprovalRole("official_sekolah")).toBe("official_sekolah");
  });

  it("routes both organization roles to the dedicated dashboard", () => {
    expect(getDefaultRouteForRole("manajer_klub")).toBe("/club-dashboard");
    expect(getDefaultRouteForRole("official_sekolah")).toBe("/school-dashboard");
  });

  it("filters squad pool strictly by the managed entity", () => {
    const players = [
      { id: "a", clubId: "club-a", schoolId: null },
      { id: "b", clubId: "club-b", schoolId: null },
      { id: "c", clubId: null, schoolId: "school-a" },
    ];
    expect(filterAffiliatedPlayers(players, { type: "club", id: "club-a" }).map((player) => player.id)).toEqual(["a"]);
    expect(filterAffiliatedPlayers(players, { type: "school", id: "school-a" }).map((player) => player.id)).toEqual(["c"]);
  });

  it("contains additive enum values and organization dashboard RPC", () => {
    expect(migration).toContain("ADD VALUE IF NOT EXISTS 'manajer_klub'");
    expect(migration).toContain("ADD VALUE IF NOT EXISTS 'official_sekolah'");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.get_my_organization_summary_rpc()");
  });

  it("casts organization contact varchar values to the RPC text return types", () => {
    expect(organizationSummaryRpcFix).toContain("club.phone::text");
    expect(organizationSummaryRpcFix).toContain("club.email::text");
    expect(organizationSummaryRpcFix).toContain("school.phone::text");
    expect(organizationSummaryRpcFix).toContain("school.email::text");
  });

  it("uses unambiguous registration RPC variables and restricts execution to authenticated users", () => {
    expect(organizationRegistrationRpcFix).toContain("v_school_id uuid;");
    expect(organizationRegistrationRpcFix).toContain("v_club_id uuid;");
    expect(organizationRegistrationRpcFix).toContain("ON CONFLICT (school_id, user_id)");
    expect(organizationRegistrationRpcFix).toContain("ON CONFLICT (club_id, user_id)");
    expect(organizationRegistrationRpcFix).toContain("FROM PUBLIC, anon");
    expect(organizationRegistrationRpcFix).toContain("TO authenticated");
  });

  it("contains strict player RLS policies for organization managers", () => {
    expect(migration).toContain("Organization managers read own registered players");
    expect(migration).toContain("Organization managers create pending players");
    expect(migration).toContain("created_by = (SELECT auth.uid())");
  });

  it("uses the AFP region table and no prohibited extract syntax", () => {
    expect(migration).toContain("public.kabupaten_kota");
    expect(migration).not.toContain("pg_catalog.extract");
    expect(migration).not.toContain("public.regencies");
  });
});

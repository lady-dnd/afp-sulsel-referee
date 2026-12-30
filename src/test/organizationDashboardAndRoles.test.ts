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
const pendingVerificationRegionRpc = readFileSync(
  `${process.cwd()}/database/migrations/0035_pending_verification_region_rpcs.sql`,
  "utf8",
);
const organizationVerificationStatusMigration = readFileSync(
  `${process.cwd()}/database/migrations/0036_organization_verification_status.sql`,
  "utf8",
);
const organizationResubmissionMigration = readFileSync(
  `${process.cwd()}/database/migrations/0077_organization_verification_resubmission.sql`,
  "utf8",
);
const desktopSidebar = readFileSync(`${process.cwd()}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const mobileNav = readFileSync(`${process.cwd()}/src/components/layout/MobileNav.tsx`, "utf8");
const schoolRoute = readFileSync(`${process.cwd()}/src/routes/schools.index.tsx`, "utf8");
const clubRoute = readFileSync(`${process.cwd()}/src/routes/clubs.index.tsx`, "utf8");
const organizationVerificationDetailsDialog = readFileSync(
  `${process.cwd()}/src/components/organization/OrganizationVerificationDetailsDialog.tsx`,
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
      whatsapp_number: "081234567890",
    };
    expect(signupSchema.safeParse({ ...base, requested_role: "manajer_klub" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, requested_role: "official_sekolah" }).success).toBe(true);
  });

  it("requires a valid Indonesian WhatsApp number during account signup", () => {
    const base = {
      email: "manager@example.com",
      password: "Password123",
      full_name: "Manajer Binaan",
      kabupaten_kota_id: "11111111-1111-1111-1111-111111111111",
      requested_role: "manajer_klub",
    };

    expect(signupSchema.safeParse({ ...base, whatsapp_number: "081234567890" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, whatsapp_number: "+6281234567890" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, whatsapp_number: "12345" }).success).toBe(false);
  });

  it("normalizes both new approval roles", () => {
    expect(normalizeRegistrationApprovalRole("manajer_klub")).toBe("manajer_klub");
    expect(normalizeRegistrationApprovalRole("official_sekolah")).toBe("official_sekolah");
  });

  it("routes both organization roles to the dedicated dashboard", () => {
    expect(getDefaultRouteForRole("manajer_klub")).toBe("/club-dashboard");
    expect(getDefaultRouteForRole("official_sekolah")).toBe("/school-dashboard");
  });

  it("gives organization roles direct tournament navigation without admin overflow links", () => {
    expect(desktopSidebar).toContain('{ icon: Calendar, label: "Turnamen Futsal", path: "/events" }');
    expect(mobileNav).toContain('{ icon: Calendar, label: "Turnamen", path: "/events" }');
    expect(desktopSidebar).toMatch(
      /isClubManager\s*\|\|\s*isSchoolOfficial\s*\|\|\s*isWasit\s*\|\|\s*isEvaluator\s*\?\s*\[\]/,
    );
    expect(desktopSidebar).toContain("isAdminProvinsi() && !isClubManager && !isSchoolOfficial");
    expect(mobileNav).toContain(": isClubManager || isSchoolOfficial");
    expect(mobileNav).toContain('{ icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" }');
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

  it("uses regional RPCs for pending organization and player queues", () => {
    const organizationsHook = readFileSync(
      `${process.cwd()}/src/hooks/useOrganizations.ts`,
      "utf8",
    );
    const playersHook = readFileSync(`${process.cwd()}/src/hooks/usePlayers.ts`, "utf8");
    const playerTable = readFileSync(
      `${process.cwd()}/src/components/player/KeabsahanVerificationTable.tsx`,
      "utf8",
    );

    expect(organizationsHook).toContain("get_organization_verifications");
    expect(playersHook).toContain("get_pending_player_verifications");
    expect(playersHook).toContain("get_player_admin_directory_rpc");
    expect(playerTable).toContain("usePlayerAdminDirectory({");
    expect(playerTable).toContain('<SelectItem value="all">Semua status</SelectItem>');
    expect(pendingVerificationRegionRpc).toContain("p_entity_type text");
    expect(pendingVerificationRegionRpc).toContain("p_status text DEFAULT 'pending'");
    expect(pendingVerificationRegionRpc).toContain("Admin Kab/Kota may only read its own region");
    expect(playerTable).toContain('role === "admin_provinsi" ? "all" : kabupatenKotaId ?? "all"');
  });

  it("shows province-wide scope for AFP and locks AFK to one region in team management", () => {
    expect(schoolRoute).toContain('role === "admin_kab_kota" ? `Wilayah AFK: ${lockedRegionName ?? "Belum diatur"}` : "AFP Sulawesi Selatan"');
    expect(clubRoute).toContain('role === "admin_kab_kota" ? `Wilayah AFK: ${lockedRegionName ?? "Belum diatur"}` : "AFP Sulawesi Selatan"');
    expect(schoolRoute).toContain('disabled={role === "admin_kab_kota"}');
    expect(clubRoute).toContain('disabled={role === "admin_kab_kota"}');
  });

  it("links administrators to school management on desktop and mobile", () => {
    expect(desktopSidebar).toContain('label: "Sekolah", path: "/schools"');
    expect(mobileNav).toContain('label: "Sekolah", path: "/schools"');
    expect(schoolRoute).toContain('useOrganizationVerifications("school"');
    expect(clubRoute).toContain('useOrganizationVerifications("club"');
    expect(schoolRoute).toContain('TabsTrigger value="verify"');
    expect(clubRoute).toContain('TabsTrigger value="verify"');
    expect(schoolRoute).not.toContain('TabsTrigger value="register"');
    expect(clubRoute).not.toContain('TabsTrigger value="register"');
  });

  it("supports rejected organization review and requeue", () => {
    const organizationsHook = readFileSync(`${process.cwd()}/src/hooks/useOrganizations.ts`, "utf8");
    const managerDashboard = readFileSync(
      `${process.cwd()}/src/components/organization/OrganizationManagerDashboard.tsx`,
      "utf8",
    );
    const organizationSummaryHook = readFileSync(
      `${process.cwd()}/src/hooks/useOrganizationSummary.ts`,
      "utf8",
    );

    expect(organizationsHook).toContain('rpc("get_organization_verifications"');
    expect(organizationsHook).toContain('rpc("set_entity_verification_status"');
    expect(organizationsHook).toContain('rpc("resubmit_organization_verification"');
    expect(schoolRoute).toContain('"Kembalikan ke antrean"');
    expect(clubRoute).toContain('"Kembalikan ke antrean"');
    expect(organizationVerificationStatusMigration).toContain("verification_status = p_status");
    expect(organizationVerificationStatusMigration).toContain("school.verification_status = p_status");
    expect(organizationVerificationStatusMigration).toContain("club.verification_status = p_status");
    expect(organizationVerificationStatusMigration).toContain("REVOKE ALL ON FUNCTION public.set_entity_verification_status");
    expect(organizationResubmissionMigration).toContain("Only rejected schools can be resubmitted");
    expect(organizationResubmissionMigration).toContain("Only rejected clubs can be resubmitted");
    expect(organizationResubmissionMigration).toContain("A rejection reason is required");
    expect(organizationResubmissionMigration).toContain("get_my_organization_verification_history_rpc");
    expect(organizationSummaryHook).toContain('"get_my_organization_summary_v2_rpc"');
    expect(managerDashboard).toContain("Perbaiki Pendaftaran");
    expect(managerDashboard).toContain("Kirim Ulang untuk Verifikasi");
    expect(managerDashboard).toContain("Riwayat Verifikasi");
  });

  it("shows full school and club details from verification cards", () => {
    expect(schoolRoute).toContain("OrganizationVerificationDetailsDialog");
    expect(schoolRoute).toContain("Detail</Button>");
    expect(clubRoute).toContain("OrganizationVerificationDetailsDialog");
    expect(clubRoute).toContain("Detail</Button>");
    expect(organizationVerificationDetailsDialog).toContain('label="Kabupaten/Kota"');
    expect(organizationVerificationDetailsDialog).toContain('label="Alamat"');
    expect(organizationVerificationDetailsDialog).toContain('label="Telepon"');
    expect(organizationVerificationDetailsDialog).toContain('label="Email"');
    expect(organizationVerificationDetailsDialog).toContain('label="Catatan verifikasi"');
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

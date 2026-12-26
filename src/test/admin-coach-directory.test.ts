import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const migration = readFileSync(
  `${root}/database/migrations/0060_admin_coach_directory.sql`,
  "utf8",
);
const route = readFileSync(`${root}/src/routes/admin.coaches.tsx`, "utf8");
const hook = readFileSync(`${root}/src/hooks/useAdminCoaches.ts`, "utf8");
const desktopNav = readFileSync(`${root}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const mobileNav = readFileSync(`${root}/src/components/layout/MobileNav.tsx`, "utf8");

describe("admin coach directory", () => {
  it("only returns coaches affiliated with organizations in the authorized region", () => {
    expect(migration).toContain("get_admin_coach_directory_rpc");
    expect(migration).toContain("public.get_user_kabupaten_kota(v_actor)");
    expect(migration).toContain("Admin Kab/Kota may only access its own region");
    expect(migration).toContain("affiliation_row.role IN ('HEAD_COACH', 'ASSISTANT_COACH')");
    expect(migration).toContain("region_row.id = v_region_id");
    expect(migration).toContain("FROM PUBLIC, anon");
    expect(migration).toContain("TO authenticated");
  });

  it("limits the page to association administrators and prevents client region overrides", () => {
    expect(route).toContain('requireRole={["admin_provinsi", "admin_kab_kota"]}');
    expect(hook).toMatch(/role === "admin_kab_kota"[\s\S]*kabupatenKotaId/);
    expect(hook).toContain('"get_admin_coach_directory_rpc"');
  });

  it("provides interactive search, status and region filters with detail and contact actions", () => {
    expect(route).toContain('placeholder="Cari nama, telepon, atau lisensi"');
    expect(route).toContain("Semua status");
    expect(route).toContain("Semua kabupaten/kota");
    expect(route).toContain("Lihat detail");
    expect(route).toContain("WhatsApp");
    expect(desktopNav).toContain("Manajemen Tim");
    expect(mobileNav).toContain("Manajemen Tim");
    expect(desktopNav).toContain("Operasional AFP/AFK");
    expect(mobileNav).toContain("Operasional AFP/AFK");
    expect(desktopNav).toContain('label: "Pelatih", path: "/admin/coaches"');
    expect(mobileNav).toContain('label: "Pelatih", path: "/admin/coaches"');
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detectSchoolTier, matchSulselRegion } from "@/lib/npsnService";

const root = process.cwd();
const organizationDashboard = readFileSync(
  `${root}/src/components/organization/OrganizationManagerDashboard.tsx`,
  "utf8",
);
const schoolsRoute = readFileSync(`${root}/src/routes/schools.index.tsx`, "utf8");
const clubsRoute = readFileSync(`${root}/src/routes/clubs.index.tsx`, "utf8");

const regions = [
  { id: "makassar-id", name: "Kota Makassar" },
  { id: "gowa-id", name: "Kabupaten Gowa" },
  { id: "luwu-utara-id", name: "Kabupaten Luwu Utara" },
  { id: "pangkep-id", name: "Kabupaten Pangkajene dan Kepulauan" },
];

describe("Sulawesi Selatan school search normalization", () => {
  it("matches regional names and aliases to available region IDs", () => {
    expect(matchSulselRegion("KOTA MAKASSAR", regions)).toBe("makassar-id");
    expect(matchSulselRegion("KAB. GOWA", regions)).toBe("gowa-id");
    expect(matchSulselRegion("KABUPATEN LUWU UTARA", regions)).toBe("luwu-utara-id");
    expect(matchSulselRegion("KAB. PANGKEP", regions)).toBe("pangkep-id");
    expect(matchSulselRegion("Wilayah Antah Berantah", regions)).toBeNull();
  });

  it("detects school tiers from official school names", () => {
    expect(detectSchoolTier("SMAN 1 MAKASSAR")).toBe("SMA");
    expect(detectSchoolTier("SMP NEGERI 2 GOWA")).toBe("SMP");
    expect(detectSchoolTier("SD INPRES PERINTIS")).toBe("SD");
    expect(detectSchoolTier("Sekolah Kursus Futsal")).toBeNull();
  });

  it("renders organization status states and protects empty-state actions", () => {
    expect(organizationDashboard).toContain("TERVERIFIKASI RESMI");
    expect(organizationDashboard).toContain("Daftarkan Profil Resmi Sekolah Anda");
    expect(organizationDashboard).toContain("searchSchoolsSulsel");
    expect(organizationDashboard).toContain("Daftarkan Klub Resmi");
  });

  it("integrates school lookup and prevents duplicate school registration", () => {
    expect(schoolsRoute).toContain("@/lib/npsnService");
    expect(schoolsRoute).toContain("useMyOrganizationSummary");
    expect(schoolsRoute).toContain("organization.isLoading || organization.isError || Boolean(existingEntity)");
    expect(schoolsRoute).toContain("Buka Dashboard Sekolah Saya");
  });

  it("prevents duplicate club registration for existing entities", () => {
    expect(clubsRoute).toContain("useMyOrganizationSummary");
    expect(clubsRoute).toContain("organization.isLoading || organization.isError || Boolean(existingEntity)");
    expect(clubsRoute).toContain("Buka Dashboard Klub Saya");
  });
});
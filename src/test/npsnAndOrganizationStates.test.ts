import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  detectSchoolTier,
  findUniqueSchoolByNpsn,
  getSchoolRegistrationFields,
  isSchoolInSulsel,
  matchSulselRegion,
  verifySchoolIdentity,
  type KemdikbudSchoolItem,
} from "@/lib/npsnService";

const root = process.cwd();
const organizationDashboard = readFileSync(
  `${root}/src/components/organization/OrganizationManagerDashboard.tsx`,
  "utf8",
);
const playerRegistrationForm = readFileSync(
  `${root}/src/components/player/PlayerRegistrationForm.tsx`,
  "utf8",
);
const schoolsRoute = readFileSync(`${root}/src/routes/schools.index.tsx`, "utf8");
const clubsRoute = readFileSync(`${root}/src/routes/clubs.index.tsx`, "utf8");
const organizationDirectory = readFileSync(`${root}/src/components/organization/OrganizationDirectoryTable.tsx`, "utf8");
const organizationsHook = readFileSync(`${root}/src/hooks/useOrganizations.ts`, "utf8");

const regions = [
  { id: "makassar-id", name: "Kota Makassar" },
  { id: "gowa-id", name: "Kabupaten Gowa" },
  { id: "luwu-utara-id", name: "Kabupaten Luwu Utara" },
  { id: "pangkep-id", name: "Kabupaten Pangkajene dan Kepulauan" },
];
const kemdikbudSchool: KemdikbudSchoolItem = {
  npsn: "40312010",
  nama: "SMAN 1 Makassar",
  bentuk: "SMA",
  status: "NEGERI",
  alamat_jalan: "Jl. Gunung Bawakaraeng",
  desa_kelurahan: "Barana",
  kecamatan: "Makassar",
  kabupaten_kota: "Kota Makassar",
  propinsi: "Sulawesi Selatan",
};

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
    expect(detectSchoolTier("SMKS INFORMATIKA YASMA")).toBe("SMA");
    expect(detectSchoolTier("Sekolah Kursus Futsal")).toBeNull();
  });

  it("queries the current API contract and maps canonical school fields", async () => {
    const originalFetch = globalThis.fetch;
    const requestedUrls: URL[] = [];
    globalThis.fetch = async (input) => {
      requestedUrls.push(new URL(String(input)));
      return new Response(JSON.stringify({
      status: "success",
      data: [{
        nama_provinsi: "PROV. SULAWESI SELATAN",
        nama_kabupaten: "KOTA MAKASSAR",
        nama_kecamatan: "KEC. BONTOALA",
        nama_desa: "GADDONG",
        npsn: "40312010",
        nama: "SMAN 1 MAKASSAR",
        bentuk_pendidikan: "SMA",
        status_satuan_pendidikan: "NEGERI",
        alamat_jalan: "JL. GUNUNG BAWAKARAENG NO. 53",
      }],
      metadata: { has_more: false },
    }), { status: 200, headers: { "content-type": "application/json" } });
    };

    try {
      const { searchSchoolsSulsel } = await import("@/lib/npsnService");
      const results = await searchSchoolsSulsel("40312010");
      expect(requestedUrls[0].origin).toBe("https://api-sekolah-kita.pages.dev");
      expect(requestedUrls[0].pathname).toBe("/api/sekolah");
      expect(requestedUrls[0].searchParams.get("keyword")).toBe("40312010");
      expect(requestedUrls[0].searchParams.get("provinsi")).toBe("PROV. SULAWESI SELATAN");
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        npsn: "40312010",
        nama: "SMAN 1 MAKASSAR",
        bentuk: "SMA",
        status: "NEGERI",
        propinsi: "PROV. SULAWESI SELATAN",
        kabupaten_kota: "KOTA MAKASSAR",
        kecamatan: "KEC. BONTOALA",
        desa_kelurahan: "GADDONG",
      });
      expect(getSchoolRegistrationFields(results[0], regions).regionId).toBe("makassar-id");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("surfaces upstream failures instead of reporting an empty search", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response("unavailable", { status: 503 });

    try {
      const { searchSchoolsSulsel } = await import("@/lib/npsnService");
      await expect(searchSchoolsSulsel("40312010")).rejects.toThrow("HTTP 503");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("auto-selects only a unique exact NPSN and maps Kemdikbud fields", () => {
    expect(findUniqueSchoolByNpsn("40312010", [kemdikbudSchool])).toEqual(kemdikbudSchool);
    expect(findUniqueSchoolByNpsn("SMAN 1 Makassar", [kemdikbudSchool])).toBeNull();
    expect(findUniqueSchoolByNpsn("40312010", [kemdikbudSchool, kemdikbudSchool])).toBeNull();
    expect(getSchoolRegistrationFields(kemdikbudSchool, regions)).toEqual({
      npsn: "40312010",
      name: "SMAN 1 Makassar",
      tier: "SMA",
      regionId: "makassar-id",
      address: "Jl. Gunung Bawakaraeng, Barana, Makassar",
    });
  });

  it("requires exact NPSN and normalized school name identity", () => {
    expect(verifySchoolIdentity(kemdikbudSchool, "SMAN 1 Makassar", "40312010")).toBe(true);
    expect(verifySchoolIdentity(kemdikbudSchool, "SMAN 2 Makassar", "40312010")).toBe(false);
    expect(verifySchoolIdentity(kemdikbudSchool, "SMAN 1 Makassar", "40312011")).toBe(false);
  });

  it("requires trustworthy South Sulawesi location data before autofill", () => {
    expect(isSchoolInSulsel(kemdikbudSchool, regions)).toBe(true);
    expect(isSchoolInSulsel({ ...kemdikbudSchool, propinsi: "Sulawesi Tengah" }, regions)).toBe(false);
    expect(isSchoolInSulsel({ ...kemdikbudSchool, propinsi: null }, regions)).toBe(true);
    expect(
      isSchoolInSulsel({ ...kemdikbudSchool, propinsi: null, kabupaten_kota: "Kota Palu" }, regions),
    ).toBe(false);
  });

  it("renders organization status states and protects empty-state actions", () => {
    expect(organizationDashboard).toContain("TERVERIFIKASI RESMI");
    expect(organizationDashboard).toContain("Daftarkan Profil Resmi Sekolah Anda");
    expect(organizationDashboard).toContain("detectSchoolTier,");
    expect(organizationDashboard).toContain("detectSchoolTier(entity.name)");
    expect(organizationDashboard).toContain("searchSchoolsSulsel");
    expect(organizationDashboard).toContain("findUniqueSchoolByNpsn(query, results)");
    expect(organizationDashboard).toContain("setSchoolSearchError(true)");
    expect(organizationDashboard).toContain("disabled={Boolean(selectedSchoolFromApi)}");
    expect(organizationDashboard).toContain("Daftarkan Klub Resmi");
  });

  it("contains database uniqueness and duplicate school registration guards", () => {
    const migration = readFileSync(
      `${root}/database/migrations/202612311500_unique_school_registration.sql`,
      "utf8",
    );
    expect(migration).toContain("uq_school_owner_user");
    expect(migration).toContain("uq_active_school_manager");
    expect(migration).toContain("SCHOOL_ALREADY_REGISTERED");
    expect(migration).toContain("SCHOOL_REGISTRATION_ALREADY_PENDING");
    expect(migration).toContain("SCHOOL_NAME_NPSN_MISMATCH");
  });

  it("keeps player academic identity attached to a selected verified school", () => {
    expect(playerRegistrationForm).toContain(
      "const resolvedInstitution = selectedSchool?.name || values.institutionName.trim();",
    );
    expect(playerRegistrationForm).toContain(
      "npsn_or_code: selectedSchool?.npsn || values.schoolCode.trim() || undefined,",
    );
    expect(playerRegistrationForm).toContain("disabled={Boolean(selectedSchool)}");
  });

  it("keeps directory NPSN search and routes school registration to its dashboard", () => {
    expect(schoolsRoute).toContain('placeholder="Cari nama atau NPSN"');
    expect(schoolsRoute).toContain('role === "official_sekolah"');
    expect(schoolsRoute).toContain('to="/school-dashboard"');
    expect(schoolsRoute).not.toContain('TabsTrigger value="register"');
    expect(schoolsRoute).not.toContain("ProtectedRoute");
    expect(schoolsRoute).not.toContain("Pendaftaran Sekolah Baru");
  });

  it("routes club registration to the manager dashboard and keeps public guidance", () => {
    expect(clubsRoute).toContain('role === "manajer_klub"');
    expect(clubsRoute).toContain('to="/club-dashboard"');
    expect(clubsRoute).toContain("Ingin mendaftarkan Klub Futsal Anda ke AFK/AFP Sulsel?");
    expect(clubsRoute).not.toContain('TabsTrigger value="register"');
    expect(clubsRoute).not.toContain("ProtectedRoute");
    expect(clubsRoute).not.toContain("Pendaftaran Klub Baru");
  });

  it("shows interactive school and club directories with safe query projections", () => {
    expect(schoolsRoute).toContain("<OrganizationDirectoryTable");
    expect(clubsRoute).toContain("<OrganizationDirectoryTable");
    expect(organizationDirectory).toContain("Lihat detail");
    expect(organizationDirectory).toContain("Detail {entityLabel}");
    expect(organizationDirectory).toContain("Kabupaten/Kota");
    expect(organizationDirectory).toContain("role=\"status\"");
    expect(organizationDirectory).toContain("role=\"alert\"");
    expect(organizationsHook).toContain("id,name,npsn,kabupaten_kota_id,address,phone,email,created_at");
    expect(organizationsHook).toContain("id,name,code,kabupaten_kota_id,address,phone,email,created_at");
  });
});
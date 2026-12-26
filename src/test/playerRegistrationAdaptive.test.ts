import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  validatePlayerRegistrationStep,
  type RegistrationFormValues,
} from "@/lib/playerRegistrationValidation";
import type { PlayerDocumentType } from "@/lib/playerIdentity";

const root = process.cwd();
const playersRoute = readFileSync(`${root}/src/routes/players.index.tsx`, "utf8");

const baseValues: RegistrationFormValues = {
  nik: "7371010101100001",
  nisn: "",
  fullName: "Atlet Uji",
  nickname: "",
  gender: "M",
  birthPlace: "Makassar",
  dateOfBirth: "2012-01-01",
  bloodType: "",
  heightCm: "",
  weightKg: "",
  dominantFoot: "",
  primaryPosition: "flank",
  regionId: "region-makassar",
  tier: "",
  institutionName: "",
  schoolCode: "",
  studentIdNumber: "",
  yearStart: String(new Date().getFullYear()),
  yearEnd: "",
  academicStatus: "aktif",
  schoolId: "",
  clubId: "club-test",
};

const photo = new File(["photo"], "player.png", { type: "image/png" });
const baseDocuments: Partial<Record<PlayerDocumentType, File>> = {
  akta_kelahiran: new File(["akta"], "akta.pdf", { type: "application/pdf" }),
  kia: new File(["kia"], "kia.pdf", { type: "application/pdf" }),
};

describe("adaptive player registration contract", () => {
  it("allows a club player without NISN, school history, or school report", () => {
    const options = { isClubMode: true, isSchoolMode: false };
    expect(validatePlayerRegistrationStep(1, baseValues, photo, {}, options)).toBeNull();
    expect(validatePlayerRegistrationStep(2, baseValues, photo, {}, options)).toBeNull();
    expect(validatePlayerRegistrationStep(3, baseValues, photo, baseDocuments, options)).toBeNull();
  });

  it("requires school NISN, a school tier and school affiliation", () => {
    const options = { isClubMode: false, isSchoolMode: true };
    expect(validatePlayerRegistrationStep(1, baseValues, photo, {}, options)).toMatch(
      /NISN wajib/i,
    );

    const withNisn = { ...baseValues, nisn: "1234567890" };
    expect(validatePlayerRegistrationStep(1, withNisn, photo, {}, options)).toBeNull();
    expect(validatePlayerRegistrationStep(2, withNisn, photo, {}, options)).toMatch(/jenjang/i);

    const withTier = { ...withNisn, tier: "SMP" as const };
    expect(validatePlayerRegistrationStep(2, withTier, photo, {}, options)).toMatch(
      /sekolah binaan/i,
    );
    expect(
      validatePlayerRegistrationStep(
        2,
        { ...withTier, schoolId: "school-test", institutionName: "SMP Binaan" },
        photo,
        {},
        options,
      ),
    ).toBeNull();
  });

  it("requires academic documents for school mode but accepts KIA instead of KK", () => {
    const schoolValues = {
      ...baseValues,
      nisn: "1234567890",
      tier: "SMP" as const,
      schoolId: "school-test",
      institutionName: "SMP Binaan",
    };
    const options = { isClubMode: false, isSchoolMode: true };
    expect(validatePlayerRegistrationStep(3, schoolValues, photo, baseDocuments, options)).toMatch(
      /Rapor/i,
    );
    expect(
      validatePlayerRegistrationStep(
        3,
        schoolValues,
        photo,
        { ...baseDocuments, rapor: new File(["rapor"], "rapor.pdf", { type: "application/pdf" }) },
        options,
      ),
    ).toBeNull();
  });

  it("wires organization managers to the squad catalog and registration action", () => {
    expect(playersRoute).toContain("useMyManagedEntities()");
    expect(playersRoute).toMatch(
      /useOrganizationSquad\(\s*organizationManager \? entityType : undefined,\s*targetEntityId,\s*true,?\s*\)/,
    );
    expect(playersRoute).toContain("Katalog Skuad Binaan");
    expect(playersRoute).toContain("+ Tambah Pemain Binaan");
    expect(playersRoute).toContain("Kembali ke Katalog Skuad");
    expect(playersRoute).toContain("player.nik");
    expect(playersRoute).toContain("player.nisn");
    expect(playersRoute).toContain("player.verification_status");
  });

  it("keeps registration off the shared admin route", () => {
    expect(playersRoute).not.toContain('TabsTrigger value="register"');
    expect(playersRoute).not.toContain("const canVerify");
    expect(playersRoute).toContain("<KeabsahanVerificationTable />");
    expect(playersRoute).toContain("organizationManager ? (");
  });
});

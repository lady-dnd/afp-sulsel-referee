import type { PlayerAcademicTier, PlayerDocumentType } from "@/lib/playerIdentity";

export interface RegistrationFormValues {
  nik: string;
  nisn: string;
  fullName: string;
  nickname: string;
  gender: "M" | "F" | "";
  birthPlace: string;
  dateOfBirth: string;
  bloodType: string;
  heightCm: string;
  weightKg: string;
  dominantFoot: "left" | "right" | "both" | "";
  primaryPosition: "anchor" | "flank" | "pivot" | "goalkeeper" | "";
  regionId: string;
  tier: PlayerAcademicTier | "";
  institutionName: string;
  schoolCode: string;
  studentIdNumber: string;
  yearStart: string;
  yearEnd: string;
  academicStatus: "aktif" | "tamat" | "pindah";
  schoolId: string;
  clubId: string;
}

export function validatePlayerRegistrationStep(
  step: number,
  values: RegistrationFormValues,
  photo: File | null,
  documents: Partial<Record<PlayerDocumentType, File>>,
  options: { isClubMode: boolean; isSchoolMode: boolean; institutionName?: string },
): string | null {
  const resolvedInstitution = options.institutionName ?? values.institutionName.trim();
  const hasAcademicDetails = Boolean(
    values.tier ||
    values.schoolId ||
    values.institutionName.trim() ||
    values.schoolCode.trim() ||
    values.studentIdNumber.trim() ||
    values.yearEnd,
  );
  const requiresAcademic = options.isSchoolMode || !options.isClubMode;
  const requiresSchoolDocuments = options.isSchoolMode || !options.isClubMode;

  if (step === 1) {
    if (!/^\d{16}$/.test(values.nik)) return "NIK harus terdiri dari 16 angka.";
    if (options.isSchoolMode && !values.nisn) return "NISN wajib diisi untuk siswa-atlet.";
    if (values.nisn && !/^\d{10}$/.test(values.nisn)) return "NISN harus terdiri dari 10 angka.";
    if (values.fullName.trim().length < 2) return "Nama lengkap wajib diisi.";
    if (!values.birthPlace.trim() || !values.dateOfBirth || !values.gender || !values.regionId)
      return "Lengkapi tempat dan tanggal lahir, jenis kelamin, serta wilayah.";
    if (values.dateOfBirth > new Date().toISOString().slice(0, 10))
      return "Tanggal lahir tidak boleh di masa depan.";
    if (!photo) return "Foto pemain wajib diunggah.";
  }

  if (step === 2) {
    if (options.isClubMode && !values.clubId) return "Pilih klub pendaftar.";
    if (requiresAcademic || hasAcademicDetails) {
      if (
        !values.tier ||
        resolvedInstitution.length < 2 ||
        (options.isSchoolMode && !values.schoolId)
      ) {
        return options.isSchoolMode
          ? "Pilih jenjang dan sekolah binaan."
          : "Pilih jenjang dan isi nama institusi.";
      }
      if (options.isSchoolMode && values.academicStatus !== "aktif")
        return "Status siswa-atlet harus aktif.";

      const startYear = Number(values.yearStart);
      const endYear = values.yearEnd ? Number(values.yearEnd) : null;
      if (
        !Number.isInteger(startYear) ||
        startYear < 1950 ||
        startYear > new Date().getFullYear()
      ) {
        return "Tahun masuk tidak valid.";
      }
      if (
        endYear !== null &&
        (!Number.isInteger(endYear) ||
          endYear < startYear ||
          endYear > new Date().getFullYear() + 10)
      ) {
        return "Tahun lulus tidak valid.";
      }
      if (values.academicStatus !== "aktif" && endYear === null)
        return "Tahun lulus wajib diisi untuk status tamat atau pindah.";
    }
  }

  if (step === 3) {
    if (!documents.akta_kelahiran || (!documents.kartu_keluarga && !documents.kia))
      return "Akta kelahiran dan Kartu Keluarga atau KIA wajib dilampirkan.";
    if (requiresSchoolDocuments) {
      const requiredSchoolDocument = values.tier === "MAHASISWA" ? "ktm" : "rapor";
      if (!documents[requiredSchoolDocument])
        return values.tier === "MAHASISWA"
          ? "KTM wajib dilampirkan untuk jenjang mahasiswa."
          : "Rapor terakhir wajib dilampirkan.";
    }
  }

  return null;
}

export const PLAYER_REGISTRATION_CODE_PATTERN = /^AFP-PL-[0-9]{4}-[0-9]{5}$/;

export type PlayerAcademicTier = "SD" | "SMP" | "SMA" | "MAHASISWA";
export type PlayerVerificationStatus = "pending" | "verified" | "rejected" | "suspended";
export type PlayerDocumentType =
  "akta_kelahiran" | "kartu_keluarga" | "kia" | "ijazah_sd" | "ijazah_smp" | "rapor" | "ktm";

export function isValidPlayerRegistrationCode(value: string): boolean {
  return PLAYER_REGISTRATION_CODE_PATTERN.test(value);
}

export function calculatePlayerAge(dateOfBirth: string, asOf = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  if (!match) return null;

  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]);
  const birthDay = Number(match[3]);
  const birthDate = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay));
  if (
    birthDate.getUTCFullYear() !== birthYear ||
    birthDate.getUTCMonth() !== birthMonth - 1 ||
    birthDate.getUTCDate() !== birthDay
  ) {
    return null;
  }

  const currentYear = asOf.getUTCFullYear();
  const currentMonth = asOf.getUTCMonth() + 1;
  const currentDay = asOf.getUTCDate();
  let age = currentYear - birthYear;
  if (currentMonth < birthMonth || (currentMonth === birthMonth && currentDay < birthDay)) age -= 1;
  return age < 0 ? null : age;
}

export function getPlayerAgeCategory(dateOfBirth: string, asOf = new Date()): string | null {
  const age = calculatePlayerAge(dateOfBirth, asOf);
  if (age === null) return null;
  if (age <= 10) return "U-10 Grassroots";
  if (age <= 12) return "U-12 Grassroots";
  if (age <= 15) return "U-15";
  if (age <= 18) return "U-18";
  return "Umum";
}

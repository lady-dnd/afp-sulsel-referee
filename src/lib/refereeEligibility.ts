export type RefereeLicenseStatus = "active" | "inactive" | "unverified";
export type FitnessTestStatus = "passed" | "failed" | "stale" | "missing";

export interface LicenseEligibilityRecord {
  is_active: boolean | null;
}

export interface FitnessEligibilityRecord {
  test_date: string;
  status: "passed" | "failed";
}

export interface RefereeEligibilityRecord {
  licenses: LicenseEligibilityRecord[];
  fitnessTests: FitnessEligibilityRecord[];
  legacyLicense?: LicenseEligibilityRecord | null;
}

const FITNESS_VALIDITY_DAYS = 365;
const DAY_MS = 86_400_000;

function parseDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const timestamp = Date.UTC(year, month - 1, day);
  const parsed = new Date(timestamp);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return timestamp;
}

function getLatestFitnessTest(
  tests: FitnessEligibilityRecord[],
): FitnessEligibilityRecord | undefined {
  return [...tests]
    .filter((test) => parseDate(test.test_date) !== null)
    .sort((left, right) => right.test_date.localeCompare(left.test_date))[0];
}

export function getOverallRefereeLicenseStatus(
  licenses: LicenseEligibilityRecord[],
  legacyLicense?: LicenseEligibilityRecord | null,
): RefereeLicenseStatus {
  const candidates = licenses.length > 0 ? licenses : legacyLicense ? [legacyLicense] : [];
  if (candidates.some((license) => license.is_active === true)) return "active";
  if (candidates.some((license) => license.is_active === false)) return "inactive";
  return "unverified";
}

export function getFitnessTestStatus(
  tests: FitnessEligibilityRecord[],
  today: string,
): FitnessTestStatus {
  const todayTimestamp = parseDate(today);
  if (todayTimestamp === null) return "missing";

  const latestTest = getLatestFitnessTest(tests);
  if (!latestTest) return "missing";
  const latestTestTimestamp = parseDate(latestTest.test_date);
  if (latestTestTimestamp === null || latestTestTimestamp > todayTimestamp) return "missing";
  if (latestTest.status === "failed") return "failed";
  return todayTimestamp - latestTestTimestamp <= FITNESS_VALIDITY_DAYS * DAY_MS
    ? "passed"
    : "stale";
}

export function getFitnessDaysRemaining(
  tests: FitnessEligibilityRecord[],
  today: string,
): number | null {
  const todayTimestamp = parseDate(today);
  const latestTest = getLatestFitnessTest(tests);
  if (todayTimestamp === null || !latestTest || latestTest.status !== "passed") return null;

  const latestTestTimestamp = parseDate(latestTest.test_date);
  if (latestTestTimestamp === null || latestTestTimestamp > todayTimestamp) return null;
  return Math.max(
    0,
    FITNESS_VALIDITY_DAYS - Math.floor((todayTimestamp - latestTestTimestamp) / DAY_MS),
  );
}

export function getRefereeAssignmentWarnings(
  record: RefereeEligibilityRecord,
  today: string,
): string[] {
  const licenseStatus = getOverallRefereeLicenseStatus(record.licenses, record.legacyLicense);
  const fitnessStatus = getFitnessTestStatus(record.fitnessTests, today);
  const warnings: string[] = [];

  if (licenseStatus === "inactive") warnings.push("Lisensi wasit nonaktif");
  if (licenseStatus === "unverified") warnings.push("Lisensi belum terverifikasi");
  if (fitnessStatus === "failed") {
    warnings.push("PERINGATAN KRITIS: Tes fisik terakhir tidak lulus");
  }
  if (fitnessStatus === "stale") {
    warnings.push("PERINGATAN: Masa berlaku tes fisik telah melebihi 1 tahun (wajib tes ulang)");
  }
  if (fitnessStatus === "missing") warnings.push("Belum memiliki catatan tes fisik tahunan");

  return warnings;
}

export type LicenseExpiryStatus = "active" | "expiring" | "expired" | "inactive" | "unknown";
export type FitnessTestStatus = "passed" | "failed" | "stale" | "missing";
export type LicenseExpiryReminderStage = 30 | 60;

export interface LicenseEligibilityRecord {
  expiry_date: string | null;
  is_active: boolean;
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

function subtractOneCalendarYear(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const targetYear = year - 1;
  const daysInMonth = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  return `${targetYear}-${String(month).padStart(2, "0")}-${String(Math.min(day, daysInMonth)).padStart(2, "0")}`;
}

export function getLicenseExpiryStatus(
  license: LicenseEligibilityRecord | null | undefined,
  today: string,
): LicenseExpiryStatus {
  if (!license) return "unknown";
  if (!license.expiry_date) return license.is_active ? "unknown" : "inactive";
  if (parseDate(today) === null) return "unknown";

  const expiryTimestamp = parseDate(license.expiry_date);
  const todayTimestamp = parseDate(today);
  if (expiryTimestamp === null || todayTimestamp === null) return "unknown";
  if (expiryTimestamp < todayTimestamp) return "expired";
  if (!license.is_active) return "inactive";

  const daysUntilExpiry = Math.floor((expiryTimestamp - todayTimestamp) / 86_400_000);
  return daysUntilExpiry <= 60 ? "expiring" : "active";
}

export function getLicenseExpiryReminderStage(
  daysUntilExpiry: number,
): LicenseExpiryReminderStage | null {
  if (!Number.isInteger(daysUntilExpiry) || daysUntilExpiry < 1 || daysUntilExpiry > 60) {
    return null;
  }
  return daysUntilExpiry <= 30 ? 30 : 60;
}

export function getOverallLicenseExpiryStatus(
  licenses: LicenseEligibilityRecord[],
  legacyLicense: LicenseEligibilityRecord | null | undefined,
  today: string,
): LicenseExpiryStatus {
  const candidates = licenses.length > 0 ? licenses : legacyLicense ? [legacyLicense] : [];
  const priority: Record<LicenseExpiryStatus, number> = {
    active: 0,
    expiring: 1,
    expired: 2,
    inactive: 3,
    unknown: 4,
  };
  return (
    candidates
      .map((license) => getLicenseExpiryStatus(license, today))
      .sort((left, right) => priority[left] - priority[right])[0] ?? "unknown"
  );
}

export function getFitnessTestStatus(
  tests: FitnessEligibilityRecord[],
  today: string,
): FitnessTestStatus {
  const todayTimestamp = parseDate(today);
  if (todayTimestamp === null) return "missing";

  const latestTest = [...tests]
    .filter((test) => parseDate(test.test_date) !== null)
    .sort((left, right) => right.test_date.localeCompare(left.test_date))[0];
  if (!latestTest) return "missing";

  const latestTestTimestamp = parseDate(latestTest.test_date);
  if (latestTestTimestamp === null || latestTestTimestamp > todayTimestamp) return "missing";
  if (latestTest.test_date < subtractOneCalendarYear(today)) return "stale";
  return latestTest.status;
}

export function getRefereeAssignmentWarnings(
  record: RefereeEligibilityRecord,
  today: string,
): string[] {
  const licenseStatus = getOverallLicenseExpiryStatus(record.licenses, record.legacyLicense, today);
  const fitnessStatus = getFitnessTestStatus(record.fitnessTests, today);
  const warnings: string[] = [];

  if (licenseStatus === "expired") warnings.push("Lisensi telah kedaluwarsa");
  if (licenseStatus === "expiring") warnings.push("Lisensi akan kedaluwarsa dalam 60 hari");
  if (licenseStatus === "inactive") warnings.push("Lisensi tidak aktif");
  if (licenseStatus === "unknown") warnings.push("Lisensi aktif belum tercatat");
  if (fitnessStatus === "failed") warnings.push("Tes fisik terakhir tidak lulus");
  if (fitnessStatus === "stale" || fitnessStatus === "missing") {
    warnings.push("Belum lulus tes fisik dalam 12 bulan terakhir");
  }

  return warnings;
}

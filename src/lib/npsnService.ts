export interface KemdikbudSchoolItem {
  npsn: string;
  nama: string;
  bentuk: string;
  status: string;
  alamat_jalan?: string | null;
  desa_kelurahan?: string | null;
  kecamatan?: string | null;
  kabupaten_kota?: string | null;
  propinsi?: string | null;
  kode_kab_kota?: string | null;
}

type Region = { id: string; name: string };

function normalizeRegion(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\b(KABUPATEN|KAB|KOTA)\b/g, " ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function canonicalRegion(value: string) {
  const normalized = normalizeRegion(value);
  const aliases: Record<string, string> = {
    PANGKEP: "PANGKAJENE DAN KEPULAUAN",
    PANGKAJENE: "PANGKAJENE DAN KEPULAUAN",
    "PANGKAJENE KEPULAUAN": "PANGKAJENE DAN KEPULAUAN",
    SIDRAP: "SIDENRENG RAPPANG",
    SELAYAR: "KEPULAUAN SELAYAR",
  };
  return aliases[normalized] ?? normalized;
}

export function matchSulselRegion(regionNameOrCode: string, availableRegions: Region[]): string | null {
  if (!regionNameOrCode.trim()) return null;

  const target = canonicalRegion(regionNameOrCode);
  const matched = availableRegions.find((region) => canonicalRegion(region.name) === target);
  return matched?.id ?? null;
}

export function detectSchoolTier(bentukOrName: string): "SD" | "SMP" | "SMA" | null {
  const value = bentukOrName.toUpperCase();
  if (/\b(SMA|SMAN|SMAS|SMK|SMKN|SMKS|MA|MAN|MAS|SLTA)\b/.test(value)) return "SMA";
  if (/\b(SMP|SMPN|SMPS|MTS|MTs)\b/i.test(value)) return "SMP";
  if (/\b(SD|SDN|SDS|MI|MIN|MIS)\b/.test(value)) return "SD";
  return null;
}

export function findUniqueSchoolByNpsn(
  query: string,
  schools: KemdikbudSchoolItem[],
): KemdikbudSchoolItem | null {
  const npsn = query.trim();
  if (!/^\d{8}$/.test(npsn)) return null;

  const matches = schools.filter((school) => school.npsn === npsn);
  return matches.length === 1 ? matches[0] : null;
}

export function isSchoolInSulsel(school: KemdikbudSchoolItem, availableRegions: Region[]): boolean {
  const province = school.propinsi?.trim();
  if (province) return /sulawesi\s*selatan|\bsulsel\b/i.test(province);
  return Boolean(
    school.kabupaten_kota && matchSulselRegion(school.kabupaten_kota, availableRegions),
  );
}

export function getSchoolRegistrationFields(school: KemdikbudSchoolItem, regions: Region[]) {
  return {
    npsn: school.npsn,
    name: school.nama,
    tier: detectSchoolTier(school.bentuk) ?? detectSchoolTier(school.nama) ?? "",
    regionId: school.kabupaten_kota
      ? matchSulselRegion(school.kabupaten_kota, regions) ?? ""
      : "",
    address: [school.alamat_jalan, school.desa_kelurahan, school.kecamatan]
      .filter(Boolean)
      .join(", "),
  };
}

function getSchoolItems(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];

  const record = payload as Record<string, unknown>;
  const nested = record.dataSekolah ?? record.data ?? record.result ?? record.sekolah;
  if (Array.isArray(nested)) return nested;
  if (nested && typeof nested === "object") {
    const nestedRecord = nested as Record<string, unknown>;
    if (Array.isArray(nestedRecord.dataSekolah)) return nestedRecord.dataSekolah;
    if (Array.isArray(nestedRecord.data)) return nestedRecord.data;
  }
  return [];
}

function toSchoolItem(value: unknown): KemdikbudSchoolItem | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const npsn = String(record.npsn ?? "").trim();
  const nama = String(record.nama ?? record.sekolah ?? record.nama_sekolah ?? "").trim();
  if (!/^\d{8}$/.test(npsn) || !nama) return null;

  return {
    npsn,
    nama,
    bentuk: String(record.bentuk ?? record.bentuk_pendidikan ?? ""),
    status: String(record.status ?? ""),
    alamat_jalan: (record.alamat_jalan ?? record.alamat ?? null) as string | null,
    desa_kelurahan: (record.desa_kelurahan ?? null) as string | null,
    kecamatan: (record.kecamatan ?? null) as string | null,
    kabupaten_kota: (record.kabupaten_kota ?? record.kabupaten ?? record.kab_kota ?? null) as string | null,
    propinsi: (record.propinsi ?? record.provinsi ?? record.province ?? null) as string | null,
    kode_kab_kota: (record.kode_kab_kota ?? null) as string | null,
  };
}

export async function searchSchoolsSulsel(query: string, signal?: AbortSignal): Promise<KemdikbudSchoolItem[]> {
  const search = query.trim();
  if (!search || signal?.aborted) return [];

  const url = /^\d{8}$/.test(search)
    ? `https://api-sekolah-indonesia.vercel.app/sekolah?npsn=${encodeURIComponent(search)}`
    : `https://api-sekolah-indonesia.vercel.app/sekolah/s?sekolah=${encodeURIComponent(search)}&page=1&perPage=15`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return [];

    const payload: unknown = await response.json();
    const schools = getSchoolItems(payload)
      .map(toSchoolItem)
      .filter((school): school is KemdikbudSchoolItem => school !== null)
      .filter((school) => !school.propinsi || /sulawesi\s*selatan|\bsulsel\b/i.test(school.propinsi));
    return /^\d{8}$/.test(search)
      ? schools.filter((school) => school.npsn === search)
      : schools;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
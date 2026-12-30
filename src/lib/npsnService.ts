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

export function normalizeSchoolName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function verifySchoolIdentity(
  school: KemdikbudSchoolItem,
  name: string,
  npsn: string,
): boolean {
  return /^\d{8}$/.test(npsn.trim())
    && school.npsn === npsn.trim()
    && normalizeSchoolName(school.nama) === normalizeSchoolName(name);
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
  const text = (...keys: string[]) => {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  };
  const npsn = text("npsn");
  const nama = text("nama", "sekolah", "nama_sekolah");
  if (!/^\d{8}$/.test(npsn) || !nama) return null;

  return {
    npsn,
    nama,
    bentuk: text("bentuk", "bentuk_pendidikan"),
    status: text("status", "status_satuan_pendidikan"),
    alamat_jalan: text("alamat_jalan", "alamat") || null,
    desa_kelurahan: text("desa_kelurahan", "nama_desa") || null,
    kecamatan: text("kecamatan", "nama_kecamatan") || null,
    kabupaten_kota: text("kabupaten_kota", "nama_kabupaten", "kabupaten", "kab_kota") || null,
    propinsi: text("propinsi", "nama_provinsi", "provinsi", "province") || null,
    kode_kab_kota: text("kode_kab_kota") || null,
  };
}

export async function searchSchoolsSulsel(query: string, signal?: AbortSignal): Promise<KemdikbudSchoolItem[]> {
  const search = query.trim();
  if (!search || signal?.aborted) return [];

  const url = new URL("https://api-sekolah-kita.pages.dev/api/sekolah");
  url.searchParams.set("keyword", search);
  url.searchParams.set("provinsi", "PROV. SULAWESI SELATAN");
  url.searchParams.set("limit", "15");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`School API returned HTTP ${response.status}.`);

    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || (payload as Record<string, unknown>).status !== "success") {
      throw new Error("School API returned an invalid response.");
    }
    const schools = getSchoolItems(payload)
      .map(toSchoolItem)
      .filter((school): school is KemdikbudSchoolItem => school !== null)
      .filter((school) => /sulawesi\s*selatan|\bsulsel\b/i.test(school.propinsi ?? ""));
    return /^\d{8}$/.test(search)
      ? schools.filter((school) => school.npsn === search)
      : schools;
  } catch (error) {
    if (signal?.aborted) return [];
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
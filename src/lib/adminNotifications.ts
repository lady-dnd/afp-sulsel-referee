const ROLE_LABELS: Record<string, string> = {
  admin_provinsi: "Admin Provinsi",
  admin_kab_kota: "Admin Kab/Kota",
  panitia: "Penyelenggara / Panitia Turnamen",
  wasit: "Wasit Futsal",
  pelatih: "Pelatih Futsal",
  pemain: "Pemain Futsal",
};

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

export function buildAdminNewAccountNotification(details: {
  fullName: string;
  requestedRole: string;
  regionName: string;
  submittedAt: string;
  reviewUrl: string;
}) {
  const requestedRole = ROLE_LABELS[details.requestedRole] ?? "Pendaftar";
  const variables = {
    full_name: details.fullName,
    requested_role: requestedRole,
    region_name: `AFK ${details.regionName}`,
    submitted_at: formatDate(details.submittedAt),
    review_url: details.reviewUrl,
  };

  return {
    variables,
    text: `Pendaftaran akun baru menunggu verifikasi. Nama: ${details.fullName}. Peran: ${requestedRole}. Wilayah: AFK ${details.regionName}. Diajukan: ${variables.submitted_at}. Tinjau di ${details.reviewUrl}.`,
  };
}

export function buildAdminNewEventNotification(details: {
  eventName: string;
  organizerName: string;
  regionName: string;
  startDate: string;
  category: string;
  reviewUrl: string;
}) {
  const variables = {
    event_name: details.eventName,
    organizer_name: details.organizerName,
    region_name: `AFK ${details.regionName}`,
    start_date: formatDate(details.startDate),
    category: details.category || "Tidak dicantumkan",
    review_url: details.reviewUrl,
  };

  return {
    variables,
    text: `Pengajuan event baru menunggu verifikasi. Event: ${details.eventName}. Penyelenggara: ${details.organizerName}. Wilayah: AFK ${details.regionName}. Tanggal: ${variables.start_date}. Kategori: ${variables.category}. Tinjau di ${details.reviewUrl}.`,
  };
}
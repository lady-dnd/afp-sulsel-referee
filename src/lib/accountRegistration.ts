export interface AccountRegistrationNotificationDetails {
  fullName: string;
  email: string;
  requestedRole: string;
  regionName: string;
}

const ROLE_LABELS: Record<string, string> = {
  wasit: "Wasit Futsal",
  panitia: "Penyelenggara / Panitia Turnamen",
  manajer_klub: "Manajer Klub Futsal",
  official_sekolah: "Official / Pembina Tim Sekolah",
  pelatih: "Pelatih Futsal",
  pemantau: "Pemantau & Pengawas Pertandingan",
  pemain: "Pemain Futsal",
};

export function buildAccountRegistrationNotification(
  details: AccountRegistrationNotificationDetails,
) {
  const requestedRole = ROLE_LABELS[details.requestedRole] ?? "Pendaftar";
  const variables = {
    full_name: details.fullName,
    email: details.email,
    requested_role: requestedRole,
    region_name: details.regionName,
  };

  return {
    variables,
    text: `Halo ${details.fullName}, pendaftaran akun AFP Sulsel Anda telah kami terima. Peran: ${requestedRole}. Wilayah: ${details.regionName}. Status: menunggu verifikasi admin. Jangan bagikan kata sandi atau kode OTP.`,
  };
}

export function buildAccountApprovalNotification(details: AccountRegistrationNotificationDetails) {
  const requestedRole = ROLE_LABELS[details.requestedRole] ?? "Pendaftar";
  const variables = {
    full_name: details.fullName,
    requested_role: requestedRole,
    region_name: details.regionName,
  };

  return {
    variables,
    text: `Halo ${details.fullName}, akun AFP Sulsel Anda telah diverifikasi dan disetujui admin. Peran: ${requestedRole}. Wilayah: ${details.regionName}. Silakan masuk ke aplikasi untuk mulai menggunakan layanan. Jangan bagikan kata sandi atau kode OTP.`,
  };
}

export interface IncompleteAccountWarningDetails {
  fullName: string;
  requestedRole: string;
  deadlineDate: string;
  actionUrl: string;
}

export function buildIncompleteAccountWarningNotification(details: IncompleteAccountWarningDetails) {
  const requestedRole = ROLE_LABELS[details.requestedRole] ?? "Pendaftar";
  const deadlineDate = new Date(`${details.deadlineDate}T12:00:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const variables = {
    full_name: details.fullName,
    requested_role: requestedRole,
    deadline_date: deadlineDate,
    action_url: details.actionUrl,
  };

  return {
    variables,
    text: `Halo ${details.fullName}, akun AFP Sulsel Anda sebagai ${requestedRole} belum lengkap. Lengkapi profil sebelum ${deadlineDate}; akun yang tetap tidak lengkap dapat dihapus otomatis setelah batas tersebut. Lengkapi di ${details.actionUrl}. Jangan bagikan kata sandi atau kode OTP.`,
  };
}

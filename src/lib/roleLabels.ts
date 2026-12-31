import type { AppRole } from "@/repositories/auth/auth-types";

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Administrator",
  admin_provinsi: "Admin Provinsi",
  admin_kab_kota: "Admin Kab/Kota",
  wasit: "Wasit Futsal",
  panitia: "Penyelenggara / Panitia",
  evaluator: "Evaluator / Penilai",
  manajer_klub: "Manajer Klub Futsal",
  official_sekolah: "Official / Pembina Tim Sekolah",
  pelatih: "Pelatih Futsal",
  pemantau: "Pemantau & Pengawas Pertandingan",
  pemain: "Pemain Futsal",
};

export function getRoleLabel(role: AppRole | null | undefined): string {
  if (!role) return "Pengguna";
  return ROLE_LABELS[role] ?? role;
}

export function getDefaultRouteForRole(role: AppRole | null): string {
  switch (role) {
    case "wasit":
      return "/referee";
    case "evaluator":
      return "/evaluations";
    case "panitia":
      return "/organizer-dashboard";
    case "manajer_klub":
      return "/club-dashboard";
    case "official_sekolah":
      return "/school-dashboard";
    case "pelatih":
      return "/coach-dashboard";
    case "pemantau":
      return "/observer-dashboard";
    case "pemain":
      return "/player-dashboard";
    case "admin_provinsi":
    case "admin_kab_kota":
    default:
      return "/dashboard";
  }
}
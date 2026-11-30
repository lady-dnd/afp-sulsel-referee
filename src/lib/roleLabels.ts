import type { AppRole } from "@/repositories/auth/auth-types";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin_provinsi: "Admin Provinsi",
  admin_kab_kota: "Admin Kab/Kota",
  wasit: "Wasit Futsal",
  panitia: "Penyelenggara / Panitia",
  evaluator: "Evaluator / Penilai",
};

export function getRoleLabel(role: AppRole | null | undefined): string {
  if (!role) return "Pengguna";
  return ROLE_LABELS[role] ?? role;
}

export function getDefaultRouteForRole(role: AppRole | null): string {
  switch (role) {
    case "wasit":
      return "/referee";
    case "panitia":
      return "/events";
    case "admin_provinsi":
    case "admin_kab_kota":
    case "evaluator":
    default:
      return "/dashboard";
  }
}
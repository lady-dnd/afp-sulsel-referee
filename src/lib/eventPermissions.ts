import type { AppRole } from "@/repositories/auth/auth-types";
export { getRefereeAssignmentWarnings } from "./refereeEligibility";
export { isEventOrganizer, canManageTournamentOperations } from "./tournamentOperationsPermissions";

export interface EventPermissionTarget {
  status: string | null | undefined;
  kabupaten_kota_id?: string | null;
  created_by?: string | null;
  organizer_user_id?: string | null;
  tournament_scope?: "LOKAL_KABUPATEN" | "LINTAS_WILAYAH" | "PROVINSI" | "NASIONAL_OPEN" | null;
}

export function isRegionalEventMatch(
  userKabupatenKotaId: string | null | undefined,
  eventKabupatenKotaId: string | null | undefined,
): boolean {
  return Boolean(userKabupatenKotaId && eventKabupatenKotaId && userKabupatenKotaId === eventKabupatenKotaId);
}

export function canApproveEvent(
  role: AppRole | null,
  userKabupatenKotaId: string | null | undefined,
  event: EventPermissionTarget,
): boolean {
  if (event.status !== "DIAJUKAN") return false;
  if (role === "admin_provinsi") return true;
  if (["LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"].includes(event.tournament_scope ?? "LOKAL_KABUPATEN")) return false;
  if (role === "admin_kab_kota") {
    return isRegionalEventMatch(userKabupatenKotaId, event.kabupaten_kota_id);
  }
  return false;
}

export function canRejectEvent(
  role: AppRole | null,
  userKabupatenKotaId: string | null | undefined,
  event: EventPermissionTarget,
): boolean {
  return canApproveEvent(role, userKabupatenKotaId, event);
}

export function canReissueRecommendation(role: AppRole | null): boolean {
  return role === "admin_provinsi";
}

export function canAddRegionalAdvisory(
  role: AppRole | null,
  userKabupatenKotaId: string | null | undefined,
  event: EventPermissionTarget,
): boolean {
  return role === "admin_kab_kota"
    && isRegionalEventMatch(userKabupatenKotaId, event.kabupaten_kota_id)
    && ["LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"].includes(
      event.tournament_scope ?? "LOKAL_KABUPATEN",
    );
}

export function canAccessAssignRefereesForEvent(
  role: AppRole | null,
  userKabupatenKotaId: string | null | undefined,
  event: Pick<EventPermissionTarget, "kabupaten_kota_id" | "tournament_scope">,
): boolean {
  if (role === "super_admin" || role === "admin_provinsi") return true;
  if (role === "admin_kab_kota") {
    if (["LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"].includes(event.tournament_scope ?? "LOKAL_KABUPATEN")) {
      return false;
    }
    return isRegionalEventMatch(userKabupatenKotaId, event.kabupaten_kota_id);
  }
  return false;
}

export function canAssignRefereesToEvent(
  role: AppRole | null,
  userKabupatenKotaId: string | null | undefined,
  event: EventPermissionTarget,
): boolean {
  if (event.status !== "DISETUJUI") return false;
  return canAccessAssignRefereesForEvent(role, userKabupatenKotaId, event);
}

export function canEditEvent(
  role: AppRole | null,
  userId: string | null | undefined,
  userKabupatenKotaId: string | null | undefined,
  event: EventPermissionTarget,
): boolean {
  if (role === "admin_provinsi") return true;
  if (event.status !== "DIAJUKAN") return false;
  if (role === "admin_kab_kota" && isRegionalEventMatch(userKabupatenKotaId, event.kabupaten_kota_id)) {
    return true;
  }
  return Boolean(userId && event.created_by === userId);
}

export function getInitialEventStatusForRole(role: AppRole | null): "DIAJUKAN" | "DISETUJUI" {
  return role === "admin_provinsi" ? "DISETUJUI" : "DIAJUKAN";
}
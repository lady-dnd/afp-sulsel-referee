import type { AppRole } from "@/repositories/auth/auth-types";

type TournamentPermissionTarget = {
  status?: string | null;
  organizer_user_id?: string | null;
  created_by?: string | null;
};

export function isEventOrganizer(
  role: AppRole | null,
  userId: string | null | undefined,
  event: TournamentPermissionTarget | null | undefined,
): boolean {
  if (!event || !userId) return false;
  if (role === "admin_provinsi") return true;
  if (role === "panitia") {
    return event.organizer_user_id === userId || event.created_by === userId;
  }
  return false;
}

export function canManageTournamentOperations(
  role: AppRole | null,
  userId: string | null | undefined,
  event: TournamentPermissionTarget | null | undefined,
): boolean {
  if (!event || event.status !== "DISETUJUI") return false;
  return isEventOrganizer(role, userId, event);
}
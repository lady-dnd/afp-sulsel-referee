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
  if (!role || !userId || !event) return false;
  return role === "panitia"
    && (event.organizer_user_id === userId || event.created_by === userId);
}

export function canManageTournamentOperations(
  role: AppRole | null,
  userId: string | null | undefined,
  event: TournamentPermissionTarget | null | undefined,
): boolean {
  if (!event || event.status !== "DISETUJUI") return false;
  return isEventOrganizer(role, userId, event);
}
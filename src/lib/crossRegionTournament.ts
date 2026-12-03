export type TournamentScope =
  | "LOKAL_KABUPATEN"
  | "LINTAS_WILAYAH"
  | "PROVINSI"
  | "NASIONAL_OPEN";

export interface CrossRegionEvent {
  tournamentScope: TournamentScope;
  hostRegencyId: string | null;
  allowedRegencyIds?: string[] | null;
}

export function isSchoolEligibleForTournament(
  schoolRegencyId: string | null,
  event: CrossRegionEvent,
): boolean {
  if (event.tournamentScope === "LOKAL_KABUPATEN") {
    return Boolean(schoolRegencyId && event.hostRegencyId && schoolRegencyId === event.hostRegencyId);
  }
  if (event.tournamentScope === "LINTAS_WILAYAH" && event.allowedRegencyIds?.length) {
    return Boolean(schoolRegencyId && event.allowedRegencyIds.includes(schoolRegencyId));
  }
  return true;
}

export function requiresCrossRegionPermit(
  schoolRegencyId: string | null,
  event: CrossRegionEvent,
): boolean {
  return Boolean(
    schoolRegencyId
    && event.hostRegencyId
    && schoolRegencyId !== event.hostRegencyId
    && (event.tournamentScope === "LINTAS_WILAYAH" || event.tournamentScope === "PROVINSI")
  );
}

export function validateCrossRegionPermit(
  permitUrl: string | null | undefined,
): boolean {
  return Boolean(permitUrl?.trim());
}

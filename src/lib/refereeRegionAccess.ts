export function isRefereeRegionLocked(
  hasKabKotaRole: boolean,
  hasProvinsiRole: boolean,
): boolean {
  return hasKabKotaRole && !hasProvinsiRole;
}

export function getEffectiveRefereeRegion(
  isRegionLocked: boolean,
  userRegionId: string | null,
  selectedRegionId?: string,
): string | undefined {
  return isRegionLocked ? userRegionId ?? undefined : selectedRegionId || undefined;
}
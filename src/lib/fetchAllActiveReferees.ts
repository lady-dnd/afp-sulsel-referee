export const REFEREE_RPC_PAGE_SIZE = 500;
export const MAX_REFEREE_RPC_PAGES = 20;

export const UNASSIGNED_REGION_FILTER = "__none__";

export interface ActiveRefereeRpcRow {
  id: string;
  full_name: string;
  license_level: string | null;
  profile_photo_url: string | null;
  is_active: boolean;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
}

export async function fetchAllActiveReferees(params: {
  kabupatenKotaId?: string;
  pageSize?: number;
  maxPages?: number;
  fetchPage: (args: {
    _is_active: true;
    _kabupaten_kota_id?: string;
    _limit: number;
    _offset: number;
  }) => Promise<{ data: ActiveRefereeRpcRow[] | null; error: unknown }>;
}): Promise<ActiveRefereeRpcRow[]> {
  const pageSize = params.pageSize ?? REFEREE_RPC_PAGE_SIZE;
  const maxPages = params.maxPages ?? MAX_REFEREE_RPC_PAGES;
  const byId = new Map<string, ActiveRefereeRpcRow>();

  for (let page = 0; page < maxPages; page += 1) {
    const offset = page * pageSize;
    const { data, error } = await params.fetchPage({
      _is_active: true,
      _kabupaten_kota_id: params.kabupatenKotaId,
      _limit: pageSize,
      _offset: offset,
    });

    if (error) throw error;

    const rows = data ?? [];
    for (const row of rows) {
      byId.set(row.id, row);
    }

    if (rows.length < pageSize) break;

    if (page === maxPages - 1) {
      console.warn("fetchAllActiveReferees reached the RPC page limit", {
        maxPages,
        rowLimit: maxPages * pageSize,
      });
      break;
    }
  }

  return Array.from(byId.values());
}

export function matchesRefereeRegionFilter(
  kabupatenKotaId: string | null,
  filterRegionId: string,
): boolean {
  if (filterRegionId === "all") return true;
  if (filterRegionId === UNASSIGNED_REGION_FILTER) return !kabupatenKotaId;
  return kabupatenKotaId === filterRegionId;
}

export function partitionActiveAssignmentRefereeIds(assignments: Array<{
  referee_id: string;
  status: string | null;
  deleted_at?: string | null;
}>): { assignedRefereeIds: Set<string>; reassignRefereeIds: Set<string> } {
  const assignedRefereeIds = new Set<string>();
  const reassignRefereeIds = new Set<string>();

  for (const assignment of assignments) {
    if (assignment.deleted_at) continue;
    if (assignment.status === "pending" || assignment.status === "confirmed") {
      assignedRefereeIds.add(assignment.referee_id);
    } else if (assignment.status === "declined" || assignment.status === "cancelled") {
      reassignRefereeIds.add(assignment.referee_id);
    }
  }

  return { assignedRefereeIds, reassignRefereeIds };
}

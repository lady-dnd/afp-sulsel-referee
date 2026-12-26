import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

export type AdminCoachDirectoryStatus = "all" | "active" | "inactive";

export interface AdminCoachDirectoryItem {
  id: string;
  full_name: string;
  phone: string;
  license_type: string | null;
  license_number: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  region_ids: string[];
  regions: string[];
  organizations: string[];
  roles: Array<"HEAD_COACH" | "ASSISTANT_COACH">;
}

export interface AdminCoachDirectoryPage {
  items: AdminCoachDirectoryItem[];
  total: number;
  limit: number;
  offset: number;
}

const coachDirectoryClient = supabase as unknown as {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ data: unknown; error: { message: string } | null }>;
};

export function useAdminCoachDirectory(filters: {
  regionId?: string;
  status: AdminCoachDirectoryStatus;
  search: string;
  page: number;
  pageSize?: number;
}) {
  const { user, role, kabupatenKotaId } = useAuth();
  const effectiveRegion =
    role === "admin_kab_kota" ? (kabupatenKotaId ?? undefined) : filters.regionId;

  return useQuery({
    queryKey: ["admin-coach-directory", user?.id, effectiveRegion, filters],
    enabled: Boolean(user && (role === "admin_provinsi" || role === "admin_kab_kota")),
    queryFn: async (): Promise<AdminCoachDirectoryPage> => {
      const limit = filters.pageSize ?? 50;
      const offset = filters.page * limit;
      const { data, error } = await coachDirectoryClient.rpc("get_admin_coach_directory_rpc", {
        p_region_id: effectiveRegion ?? null,
        p_status: filters.status,
        p_search: filters.search.trim() || null,
        p_limit: limit,
        p_offset: offset,
      });
      if (error) throw new Error(error.message);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Data direktori pelatih tidak valid.");
      }

      const page = data as Record<string, unknown>;
      if (!Array.isArray(page.items) || typeof page.total !== "number") {
        throw new Error("Data direktori pelatih tidak valid.");
      }

      return {
        items: page.items as AdminCoachDirectoryItem[],
        total: page.total,
        limit: typeof page.limit === "number" ? page.limit : limit,
        offset: typeof page.offset === "number" ? page.offset : offset,
      };
    },
  });
}

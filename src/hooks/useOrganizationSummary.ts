import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

interface OrganizationSummaryRpcClient {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
}

const organizationSummaryClient = supabase as unknown as OrganizationSummaryRpcClient;

export interface OrganizationSummary {
  entity_type: "club" | "school";
  entity_id: string;
  name: string;
  kabupaten_kota_id: string;
  region_name: string | null;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  npsn: string | null;
  code: string | null;
  legal_doc_url: string | null;
  verification_document_path: string | null;
  is_verified: boolean;
  verification_status: "pending" | "verified" | "rejected";
  verification_notes: string | null;
  total_players: number;
  verified_players: number;
}

export function useMyOrganizationSummary(entityType?: "club" | "school") {
  const { user, role } = useAuth();
  const requestedEntityType = entityType ?? (role === "official_sekolah" ? "school" : "club");
  return useQuery({
    queryKey: ["my-organization-summary", user?.id, requestedEntityType],
    enabled: Boolean(user?.id),
    retry: (failureCount, error) =>
      !(typeof error === "object" && error !== null && "code" in error) && failureCount < 3,
    queryFn: async (): Promise<OrganizationSummary | null> => {
      const { data, error } = await organizationSummaryClient.rpc("get_my_organization_summary_v2_rpc", {
        p_entity_type: requestedEntityType,
      });
      if (error) throw error;
      const rows = (data ?? []) as OrganizationSummary[];
      return rows[0] ?? null;
    },
  });
}

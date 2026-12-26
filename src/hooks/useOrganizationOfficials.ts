import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TournamentOfficialRole } from "@/lib/tournamentRegistration";

export interface OrganizationOfficial {
  id: string;
  nik: string;
  full_name: string;
  phone: string;
  license_type: string | null;
  license_number: string | null;
  roles: TournamentOfficialRole[];
  is_active: boolean;
}

export function useOrganizationOfficials(
  entityType: "school" | "club",
  entityId: string | undefined,
) {
  return useQuery({
    queryKey: ["organization-officials", entityType, entityId],
    enabled: Boolean(entityId),
    queryFn: async (): Promise<OrganizationOfficial[]> => {
      if (!entityId) return [];
      const { data, error } = await supabase.rpc("get_organization_officials_rpc", {
        p_entity_type: entityType,
        p_entity_id: entityId,
      });
      if (error) throw error;
      return (data ?? []) as OrganizationOfficial[];
    },
  });
}

export interface UpsertOrganizationOfficialInput {
  entityType: "school" | "club";
  entityId: string;
  nik: string;
  fullName: string;
  phone: string;
  roles: TournamentOfficialRole[];
  licenseType?: string;
  licenseNumber?: string;
}

export function useUpsertOrganizationOfficial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpsertOrganizationOfficialInput): Promise<string> => {
      const { data, error } = await supabase.rpc("upsert_organization_official_rpc", {
        p_entity_type: input.entityType,
        p_entity_id: input.entityId,
        p_nik: input.nik,
        p_full_name: input.fullName,
        p_phone: input.phone,
        p_roles: input.roles,
        p_license_type: input.licenseType ?? null,
        p_license_number: input.licenseNumber ?? null,
      });
      if (error) throw error;
      if (typeof data !== "string") throw new Error("Data ofisial tidak berhasil disimpan.");
      return data;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({
        queryKey: ["organization-officials", input.entityType, input.entityId],
      });
    },
  });
}

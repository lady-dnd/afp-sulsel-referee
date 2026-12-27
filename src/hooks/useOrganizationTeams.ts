import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface OrganizationTeamRow {
  team_id: string;
  team_name: string;
  event_id: string;
  event_name: string;
  category_id: string;
  category_name: string;
  category_type: string;
  team_status: string;
  is_approved: boolean;
  screening_notes: string | null;
  roster_count: number;
  created_at: string;
  event_status: string;
  group_name: string | null;
  registration_state: string;
  start_date: string | null;
  end_date: string | null;
}

export function useOrganizationTeams(entityType: "club" | "school" | undefined, entityId: string | undefined) {
  return useQuery({
    queryKey: ["organization-teams", entityType, entityId],
    enabled: Boolean(entityType && entityId),
    queryFn: async (): Promise<OrganizationTeamRow[]> => {
      if (!entityType || !entityId) return [];
      const { data, error } = await supabase.rpc("get_my_organization_teams_rpc", {
        p_entity_type: entityType,
        p_entity_id: entityId,
      });
      if (error) throw error;
      return (data ?? []) as OrganizationTeamRow[];
    },
  });
}

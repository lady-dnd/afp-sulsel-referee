import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface OrganizationMatchRow {
  id: string;
  event_id: string;
  event_name: string;
  category_id: string | null;
  category_name: string | null;
  stage_round: string | null;
  match_date: string;
  kickoff_time: string;
  court_name: string | null;
  team_side: "home" | "away";
  opponent_name: string;
  score_for: number;
  score_against: number;
  status: "scheduled" | "in_progress" | "completed" | "postponed" | "cancelled" | "abandoned";
  dsp_status: "submitted" | "missing";
  penalty_shootout: boolean;
  finalized_at: string | null;
}

export function useOrganizationMatches(entityType: "club" | "school", entityId?: string) {
  return useQuery({
    queryKey: ["organization-matches", entityType, entityId],
    enabled: Boolean(entityId),
    queryFn: async (): Promise<OrganizationMatchRow[]> => {
      const client = supabase as unknown as {
        rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
      };
      const result = await client.rpc("get_my_organization_matches_rpc", {
        p_entity_type: entityType,
        p_entity_id: entityId,
      });
      if (result.error) throw new Error(result.error.message);
      return Array.isArray(result.data) ? result.data as OrganizationMatchRow[] : [];
    },
  });
}

export function useOrganizationMatchDetail(matchId: string) {
  return useQuery({
    queryKey: ["organization-match-detail", matchId],
    enabled: Boolean(matchId),
    queryFn: async () => {
      const client = supabase as unknown as {
        rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
      };
      const result = await client.rpc("get_organization_match_detail_rpc", { p_match_id: matchId });
      if (result.error) throw new Error(result.error.message);
      return result.data as Record<string, unknown> | null;
    },
  });
}

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { PlayerRow } from "@/integrations/supabase/playerTypes";

interface SquadQueryClient {
  from(table: string): any;
}

const squadClient = supabase as unknown as SquadQueryClient;

export function useOrganizationSquad(entityType: "club" | "school" | undefined, entityId: string | undefined) {
  return useQuery({
    queryKey: ["organization-squad", entityType, entityId],
    enabled: Boolean(entityType && entityId),
    queryFn: async (): Promise<PlayerRow[]> => {
      if (!entityType || !entityId) return [];

      if (entityType === "club") {
        const affiliations = await squadClient
          .from("player_club_affiliations")
          .select("player_id")
          .eq("club_id", entityId)
          .eq("is_active", true);
        if (affiliations.error) throw affiliations.error;
        const playerIds = [...new Set((affiliations.data ?? []).map((row: { player_id: string }) => row.player_id))];
        if (!playerIds.length) return [];
        const players = await squadClient.from("players").select("*").in("id", playerIds).order("full_name");
        if (players.error) throw players.error;
        return (players.data ?? []) as PlayerRow[];
      }

      const histories = await squadClient
        .from("player_academic_history")
        .select("player_id")
        .eq("school_id", entityId)
        .eq("is_current", true);
      if (histories.error) throw histories.error;
      const playerIds = [...new Set((histories.data ?? []).map((row: { player_id: string }) => row.player_id))];
      if (!playerIds.length) return [];
      const players = await squadClient.from("players").select("*").in("id", playerIds).order("full_name");
      if (players.error) throw players.error;
      return (players.data ?? []) as PlayerRow[];
    },
  });
}

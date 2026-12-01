import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  normalizeCareerStats,
  type PlayerCareerStats,
} from "@/lib/playerCareerStats";

interface CareerRpcClient {
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
}

const careerClient = supabase as unknown as CareerRpcClient;

export function usePlayerCareerStats(barcode: string, playerId?: string) {
  return useQuery({
    queryKey: ["player-career-stats", barcode, playerId ?? null],
    enabled: Boolean(barcode || playerId),
    queryFn: async (): Promise<PlayerCareerStats> => {
      const result = await careerClient.rpc("get_player_career_stats_rpc", {
        p_barcode: barcode || null,
        p_player_id: playerId ?? null,
      });
      if (!result.error) return normalizeCareerStats(result.data);

      return normalizeCareerStats({
        total_matches: 0,
        starter_count: 0,
        substitute_count: 0,
        estimated_minutes_played: 0,
        total_goals: 0,
        penalty_goals: 0,
        total_assists: 0,
        yellow_cards: 0,
        red_cards: 0,
        clean_sheets: 0,
        tournaments_count: 0,
        match_history: [],
        certificates_list: [],
      });
    },
  });
}

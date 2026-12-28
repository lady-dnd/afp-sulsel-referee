import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface MatchTeamLineupEditorData {
  match: Record<string, unknown>;
  team: { id: string; name: string; status: string; roster_locked: boolean };
  roster: Array<{
    roster_id: string;
    player_id: string;
    player_name: string;
    jersey_number: number;
    position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
    screening_status: string;
    is_captain: boolean;
    eligible: boolean;
    reason: string | null;
  }>;
  lineup: Array<Record<string, unknown>>;
  previous_lineup: Array<Record<string, unknown>>;
  last_changed: { name: string; changed_at: string } | null;
}

export function useMatchTeamLineup(matchId: string, teamId: string) {
  return useQuery({
    queryKey: ["match-team-lineup-editor", matchId, teamId],
    enabled: Boolean(matchId && teamId),
    queryFn: async () => {
      const client = supabase as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }> };
      const result = await client.rpc("get_match_team_lineup_editor_rpc", { p_match_id: matchId, p_team_id: teamId });
      if (result.error) {
        const rpcError = result.error as { message: string; details?: string; hint?: string };
        throw new Error([rpcError.message, rpcError.details, rpcError.hint].filter(Boolean).join(" - "));
      }
      return result.data as MatchTeamLineupEditorData;
    },
  });
}

export function useSaveMatchTeamLineup(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { teamId: string; players: Array<{ roster_id: string; player_id: string; lineup_role: "STARTER" | "SUBSTITUTE"; position: string; is_captain: boolean }> }) => {
      const client = supabase as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }> };
      const result = await client.rpc("save_match_team_lineup_rpc", {
        p_match_id: matchId,
        p_team_id: input.teamId,
        p_players: input.players,
      });
      if (result.error) {
        const rpcError = result.error as { message: string; details?: string; hint?: string };
        if (rpcError.message.includes("DSP_APPROVAL_REQUIRED")) {
          const requestResult = await client.rpc("request_match_lineup_change_rpc", {
            p_match_id: matchId,
            p_team_id: input.teamId,
            p_players: input.players,
          });
          if (requestResult.error) {
            const requestError = requestResult.error as { message: string; details?: string; hint?: string };
            throw new Error([requestError.message, requestError.details, requestError.hint].filter(Boolean).join(" - "));
          }
          return requestResult.data;
        }
        throw new Error([rpcError.message, rpcError.details, rpcError.hint].filter(Boolean).join(" - "));
      }
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["match-team-lineup-editor", matchId] });
      void queryClient.invalidateQueries({ queryKey: ["organization-matches"] });
      void queryClient.invalidateQueries({ queryKey: ["match-discipline"] });
      void queryClient.invalidateQueries({ queryKey: ["match-lineup-change-status", matchId] });
      void queryClient.invalidateQueries({ queryKey: ["pending-match-lineup-changes", matchId] });
    },
  });
}

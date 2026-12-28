import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface MatchLineupChangeStatus {
  match_id: string;
  team_id: string;
  scheduled_kickoff: string;
  deadline_at: string;
  submission_state: "OPEN" | "APPROVAL_REQUIRED" | "CLOSED";
  latest_request: {
    id: string;
    status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
    requested_at: string;
    requested_by_name: string | null;
    reviewed_at: string | null;
    reviewed_by_name: string | null;
    review_note: string | null;
  } | null;
}

export interface PendingMatchLineupChange {
  id: string;
  team_id: string;
  team_name: string;
  requested_by: string;
  requested_by_name: string | null;
  requested_at: string;
  players: Array<{
    player_name: string;
    jersey_number: number;
    lineup_role: "STARTER" | "SUBSTITUTE";
    position: string;
    is_captain: boolean;
  }>;
}

interface MatchLineupRpcClient {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{
    data: unknown;
    error: { message: string; details?: string; hint?: string } | null;
  }>;
}

const client = supabase as unknown as MatchLineupRpcClient;

function errorMessage(error: { message: string; details?: string; hint?: string }) {
  return [error.message, error.details, error.hint].filter(Boolean).join(" - ");
}

export function useMatchLineupChangeStatus(matchId: string, teamId: string) {
  return useQuery({
    queryKey: ["match-lineup-change-status", matchId, teamId],
    enabled: Boolean(matchId && teamId),
    refetchInterval: 15_000,
    queryFn: async (): Promise<MatchLineupChangeStatus> => {
      const result = await client.rpc("get_match_lineup_change_status_rpc", {
        p_match_id: matchId,
        p_team_id: teamId,
      });
      if (result.error) throw new Error(errorMessage(result.error));
      return result.data as MatchLineupChangeStatus;
    },
  });
}

export function usePendingMatchLineupChanges(matchId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["pending-match-lineup-changes", matchId],
    enabled: Boolean(matchId && enabled),
    refetchInterval: enabled ? 15_000 : false,
    queryFn: async (): Promise<PendingMatchLineupChange[]> => {
      const result = await client.rpc("get_pending_match_lineup_change_requests_rpc", {
        p_match_id: matchId,
      });
      if (result.error) throw new Error(errorMessage(result.error));
      return Array.isArray(result.data) ? (result.data as PendingMatchLineupChange[]) : [];
    },
  });
}

export function useReviewMatchLineupChange(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      requestId: string;
      decision: "APPROVE" | "REJECT";
      note?: string;
    }) => {
      const result = await client.rpc("review_match_lineup_change_rpc", {
        p_request_id: input.requestId,
        p_decision: input.decision,
        p_note: input.note ?? null,
      });
      if (result.error) throw new Error(errorMessage(result.error));
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["pending-match-lineup-changes", matchId] });
      void queryClient.invalidateQueries({ queryKey: ["match-lineup-change-status", matchId] });
      void queryClient.invalidateQueries({ queryKey: ["match-team-lineup-editor", matchId] });
      void queryClient.invalidateQueries({ queryKey: ["match-discipline"] });
      void queryClient.invalidateQueries({ queryKey: ["match-player-checkins", matchId] });
      void queryClient.invalidateQueries({ queryKey: ["organization-matches"] });
    },
  });
}

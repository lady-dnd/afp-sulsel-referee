import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

interface QueryError {
  message: string;
}

interface DisciplineQueryBuilder {
  select(columns: string): DisciplineQueryBuilder;
  eq(column: string, value: unknown): DisciplineQueryBuilder;
  in(column: string, values: readonly unknown[]): DisciplineQueryBuilder;
  order(column: string, options?: { ascending?: boolean }): DisciplineQueryBuilder;
  maybeSingle(): Promise<{ data: unknown | null; error: QueryError | null }>;
  then<TResult1 = { data: unknown[] | null; error: QueryError | null }>(
    onfulfilled?: ((value: { data: unknown[] | null; error: QueryError | null }) => TResult1) | null,
  ): Promise<TResult1>;
}

interface DisciplineMutationBuilder {
  insert(values: unknown): DisciplineMutationBuilder;
  update(values: unknown): DisciplineMutationBuilder;
  delete(): DisciplineMutationBuilder;
  eq(column: string, value: unknown): DisciplineMutationBuilder;
  select(columns?: string): DisciplineMutationBuilder;
  maybeSingle(): Promise<{ data: unknown | null; error: QueryError | null }>;
  then<TResult1 = { data: unknown[] | null; error: QueryError | null }>(
    onfulfilled?: ((value: { data: unknown[] | null; error: QueryError | null }) => TResult1) | null,
  ): Promise<TResult1>;
}

interface DisciplineClient {
  from(table: string): DisciplineQueryBuilder & DisciplineMutationBuilder;
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: QueryError | null }>;
}

export interface MatchDisciplineTeam {
  id: string;
  team_name: string;
  status: string;
}

export interface MatchRosterPlayer {
  id: string;
  team_id: string;
  player_id: string;
  jersey_number: number;
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  is_captain: boolean;
  screening_status: string;
  full_name: string;
}

export interface MatchLineupRow {
  id: string;
  match_id: string;
  team_id: string;
  player_id: string;
  roster_id: string | null;
  jersey_number: number;
  lineup_role: "STARTER" | "SUBSTITUTE";
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  is_captain: boolean;
}

export interface MatchCardFine {
  id: string;
  event_id: string;
  match_id: string;
  team_id: string;
  player_id: string;
  incident_id: string | null;
  card_type: "yellow_card" | "red_card";
  fine_amount: number;
  payment_status: "UNPAID" | "PAID" | "WAIVED";
  paid_at: string | null;
  paid_to: string | null;
  receipt_number: string | null;
  notes: string | null;
}

export interface MatchPlayerCheckinRow {
  roster_id: string;
  team_id: string;
  team_side: "team_a" | "team_b";
  team_name: string;
  player_id: string;
  player_name: string;
  player_id_number: string;
  barcode_value: string;
  photo_url: string | null;
  jersey_number: number;
  position: string;
  screening_status: string;
  dsp_status: "STARTER" | "SUBSTITUTE" | null;
  dsp_submitted: boolean;
  unpaid_fine_amount: number;
  discipline_status: string;
  checked_in_at: string | null;
  checkin_phase: "PRE_MATCH" | "LATE" | null;
  late_entry_approved_at: string | null;
  late_entry_approved_by_name: string | null;
  late_entry_replaced_player_id: string | null;
  late_entry_replaced_player_name: string | null;
  checked_in_by_name: string | null;
}

export interface MatchPlayerCheckinResult {
  verdict: "VALID" | "WARNING" | "INVALID";
  reason_code: string | null;
  reason: string | null;
  player_id: string | null;
  player_name: string | null;
  player_id_number: string | null;
  barcode_value: string | null;
  photo_url: string | null;
  team_id: string | null;
  team_side: "team_a" | "team_b" | null;
  team_name: string | null;
  jersey_number: number | null;
  position: string | null;
  screening_status: string | null;
  dsp_status: "STARTER" | "SUBSTITUTE" | null;
  unpaid_fine_amount: number;
  discipline_status: string;
  checked_in_at: string | null;
  checkin_phase: "PRE_MATCH" | "LATE" | null;
  late_entry_approved_at: string | null;
  late_entry_replaced_player_id: string | null;
  late_entry_replaced_player_name: string | null;
  was_already_checked_in: boolean;
  checked_in_by_name: string | null;
}

const disciplineClient = supabase as unknown as DisciplineClient;

export function useMatchPlayerCheckins(matchId: string, enabled = true) {
  return useQuery({
    queryKey: ["match-player-checkins", matchId],
    enabled: Boolean(matchId && enabled),
    refetchInterval: enabled ? 5000 : false,
    queryFn: async (): Promise<MatchPlayerCheckinRow[]> => {
      const result = await disciplineClient.rpc("get_match_player_checkin_roster_details_rpc", {
        p_match_id: matchId,
      });
      if (result.error) throw new Error(result.error.message);
      const lineupResult = await disciplineClient
        .from("match_lineups")
        .select("player_id,position")
        .eq("match_id", matchId);
      if (lineupResult.error) throw new Error(lineupResult.error.message);
      const positionByPlayerId = new Map(
        ((lineupResult.data ?? []) as { player_id: string; position: string }[])
          .map((row) => [row.player_id, row.position]),
      );
      return ((result.data ?? []) as MatchPlayerCheckinRow[]).map((row) => ({
        ...row,
        position: positionByPlayerId.get(row.player_id) ?? row.position,
      }));
    },
  });
}

export function useCheckInMatchPlayer(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (barcode: string): Promise<MatchPlayerCheckinResult> => {
      const result = await disciplineClient.rpc("check_in_match_player_rpc", {
        p_match_id: matchId,
        p_barcode: barcode,
      });
      if (result.error) throw new Error(result.error.message);
      if (!result.data || typeof result.data !== "object") {
        throw new Error("Respons check-in tidak valid.");
      }
      return result.data as MatchPlayerCheckinResult;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["match-player-checkins", matchId] });
    },
  });
}

export function useUndoMatchPlayerCheckin(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, reason }: { playerId: string; reason: string }) => {
      const result = await disciplineClient.rpc("undo_match_player_checkin_rpc", {
        p_match_id: matchId,
        p_player_id: playerId,
        p_reason: reason,
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["match-player-checkins", matchId] });
    },
  });
}

export function useApproveLateMatchPlayerEntry(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, replacedPlayerId }: { playerId: string; replacedPlayerId: string }) => {
      const result = await disciplineClient.rpc("approve_late_match_player_entry_rpc", {
        p_match_id: matchId,
        p_player_id: playerId,
        p_replaced_player_id: replacedPlayerId,
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["match-player-checkins", matchId] });
      void queryClient.invalidateQueries({ queryKey: ["match-discipline"] });
    },
  });
}

export function useMatchDiscipline(eventId: string, matchId: string) {
  return useQuery({
    queryKey: ["match-discipline", eventId, matchId],
    enabled: Boolean(eventId && matchId),
    queryFn: async () => {
      const teamResult = await disciplineClient
        .from("event_teams")
        .select("id,team_name,status")
        .eq("event_id", eventId);
      if (teamResult.error) throw teamResult.error;
      const teams = (teamResult.data ?? []) as MatchDisciplineTeam[];

      const lineupResult = await disciplineClient
        .from("match_lineups")
        .select("*")
        .eq("match_id", matchId);
      if (lineupResult.error) throw lineupResult.error;

      const fineResult = await disciplineClient
        .from("match_card_fines")
        .select("*")
        .eq("event_id", eventId);
      if (fineResult.error) throw fineResult.error;

      const approvedTeamIds = teams
        .filter((team) => team.status === "OFFICIALLY_APPROVED")
        .map((team) => team.id);
      let rosters: MatchRosterPlayer[] = [];
      if (approvedTeamIds.length > 0) {
        const rosterResult = await disciplineClient
          .from("event_team_rosters")
          .select("id,team_id,player_id,jersey_number,position,is_captain,screening_status")
          .in("team_id", approvedTeamIds);
        if (rosterResult.error) throw rosterResult.error;

        const rosterRows = (rosterResult.data ?? []) as Omit<MatchRosterPlayer, "full_name">[];
        const playerIds = rosterRows.map((row) => row.player_id);
        let playerNames = new Map<string, string>();
        if (playerIds.length > 0) {
          const playerResult = await disciplineClient
            .from("players")
            .select("id,full_name")
            .in("id", playerIds);
          if (playerResult.error) throw playerResult.error;
          playerNames = new Map(
            ((playerResult.data ?? []) as { id: string; full_name: string }[])
              .map((player) => [player.id, player.full_name]),
          );
        }
        rosters = rosterRows.map((row) => ({
          ...row,
          full_name: playerNames.get(row.player_id) ?? "Pemain",
        }));
      }

      return {
        teams,
        rosters,
        lineups: (lineupResult.data ?? []) as MatchLineupRow[],
        fines: (fineResult.data ?? []).map((fine) => ({
          ...(fine as MatchCardFine),
          fine_amount: Number((fine as MatchCardFine).fine_amount),
        })) as MatchCardFine[],
      };
    },
  });
}

export function useSaveMatchLineups(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { teamId: string; rows: MatchLineupRow[] }) => {
      const result = await disciplineClient.rpc("save_match_team_lineup_rpc", {
        p_match_id: matchId,
        p_team_id: input.teamId,
        p_players: input.rows.map((row) => ({
          roster_id: row.roster_id,
          player_id: row.player_id,
          lineup_role: row.lineup_role,
          position: row.position,
          is_captain: row.is_captain,
        })),
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["match-discipline"] });
      void queryClient.invalidateQueries({ queryKey: ["match-dsp-official", matchId] });
      void queryClient.invalidateQueries({ queryKey: ["match-player-checkins", matchId] });
    },
  });
}

export function useSettleCardFine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      fineId: string;
      receiptNumber: string;
      paidAt: string;
      paidTo: string;
      notes: string;
    }) => {
      const result = await disciplineClient
        .from("match_card_fines")
        .update({
          payment_status: "PAID",
          receipt_number: input.receiptNumber.trim() || null,
          paid_at: input.paidAt,
          paid_to: input.paidTo,
          notes: input.notes.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", input.fineId);
      if (result.error) throw result.error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["match-discipline"] });
    },
  });
}

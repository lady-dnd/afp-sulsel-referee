import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { type MatchIncidentType, type MatchPeriod, validateMatchIncident } from "@/lib/matchSheet";

export type MatchStatus =
  "scheduled" | "in_progress" | "completed" | "postponed" | "cancelled" | "abandoned";

type EventMatchRow = {
  id: string;
  event_id: string;
  category_id?: string | null;
  match_number: number;
  stage_round: string | null;
  match_date: string;
  kickoff_time: string;
  scheduled_kickoff: string;
  venue_court: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  team_a_name: string;
  team_b_name: string;
  score_team_a: number;
  score_team_b: number;
  score_a: number;
  score_b: number;
  fouls_a_half_1: number;
  fouls_b_half_1: number;
  fouls_a_half_2: number;
  fouls_b_half_2: number;
  fouls_a_extra_time_1: number;
  fouls_b_extra_time_1: number;
  fouls_a_extra_time_2: number;
  fouls_b_extra_time_2: number;
  referee_1_id: string | null;
  referee_2_id: string | null;
  referee_3_id: string | null;
  timekeeper_id: string | null;
  match_commissioner_id: string | null;
  status: MatchStatus;
  status_code: Exclude<MatchStatus, "abandoned">;
  current_period: MatchPeriod;
  started_at: string | null;
  ended_at: string | null;
  finalized_at: string | null;
  finalized_by: string | null;
  notes: string | null;
  match_notes: string | null;
  created_at: string;
  updated_at: string;
};

type MatchIncidentRow = {
  id: string;
  match_id: string;
  minute: number;
  team_name: string;
  team: "team_a" | "team_b";
  player_number: string | null;
  player_name: string | null;
  period: MatchPeriod;
  incident_type: MatchIncidentType;
  incident_type_code: Exclude<MatchIncidentType, "foul_accumulated">;
  description: string | null;
  notes: string | null;
  recorded_by: string | null;
  player_id: string | null;
  team_id: string | null;
  assist_player_id: string | null;
  created_at: string;
};

type EventMatchTable = {
  Row: EventMatchRow;
  Insert: Omit<
    EventMatchRow,
    | "id"
    | "home_team_id"
    | "away_team_id"
    | "stage_round"
    | "scheduled_kickoff"
    | "score_team_a"
    | "score_team_b"
    | "score_a"
    | "score_b"
    | "fouls_a_half_1"
    | "fouls_b_half_1"
    | "fouls_a_half_2"
    | "fouls_b_half_2"
    | "fouls_a_extra_time_1"
    | "fouls_b_extra_time_1"
    | "fouls_a_extra_time_2"
    | "fouls_b_extra_time_2"
    | "match_commissioner_id"
    | "status"
    | "status_code"
    | "current_period"
    | "started_at"
    | "ended_at"
    | "finalized_at"
    | "finalized_by"
    | "notes"
    | "match_notes"
    | "created_at"
    | "updated_at"
  > & {
    id?: string;
    home_team_id?: string | null;
    away_team_id?: string | null;
    score_team_a?: number;
    score_team_b?: number;
    stage_round?: string | null;
    scheduled_kickoff?: string;
    score_a?: number;
    score_b?: number;
    fouls_a_half_1?: number;
    fouls_b_half_1?: number;
    fouls_a_half_2?: number;
    fouls_b_half_2?: number;
    fouls_a_extra_time_1?: number;
    fouls_b_extra_time_1?: number;
    fouls_a_extra_time_2?: number;
    fouls_b_extra_time_2?: number;
    match_commissioner_id?: string | null;
    status?: MatchStatus;
    status_code?: Exclude<MatchStatus, "abandoned">;
    current_period?: MatchPeriod;
    started_at?: string | null;
    ended_at?: string | null;
    finalized_at?: string | null;
    finalized_by?: string | null;
    notes?: string | null;
    match_notes?: string | null;
    created_at?: string;
    updated_at?: string;
  };
  Update: Partial<EventMatchRow>;
  Relationships: [];
};

type MatchIncidentTable = {
  Row: MatchIncidentRow;
  Insert: Omit<MatchIncidentRow, "id" | "created_at"> & { id?: string; created_at?: string };
  Update: Partial<MatchIncidentRow>;
  Relationships: [];
};

type MatchSheetDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      event_matches: EventMatchTable;
      match_incidents: MatchIncidentTable;
    };
  };
};

const matchSupabase = supabase as unknown as SupabaseClient<MatchSheetDatabase>;
const matchOfficialsRpcClient = supabase as unknown as {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

export type MatchSheetApprovalRole = "referee_1" | "referee_2";

export interface MatchSheetRefereeApproval {
  role: MatchSheetApprovalRole;
  name: string;
  license_level: string | null;
  approved_at: string;
}

export interface MatchSheetApprovalStatus {
  status: "not_finalized" | "awaiting_approvals" | "issued" | "revoked";
  approval_count: number;
  approvals: MatchSheetRefereeApproval[];
  both_referees_assigned: boolean;
  can_approve: boolean;
  document_number: string | null;
  verification_token: string | null;
  issued_at: string | null;
}

export function useMatchSheetApprovalStatus(matchId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["match-sheet-approval-status", matchId],
    queryFn: async () => {
      const { data, error } = await matchOfficialsRpcClient.rpc(
        "get_match_sheet_approval_status",
        { p_match_id: matchId },
      );
      if (error) throw new Error(error.message);
      return data as MatchSheetApprovalStatus;
    },
    enabled: Boolean(matchId) && enabled,
    refetchInterval: (query) =>
      query.state.status === "error"
      || query.state.data?.status === "issued"
      || query.state.data?.status === "revoked"
        ? false
        : 10_000,
  });
}

export function useApproveMatchSheet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (matchId: string) => {
      const { data, error } = await matchOfficialsRpcClient.rpc(
        "approve_match_sheet",
        { p_match_id: matchId },
      );
      if (error) throw new Error(error.message);
      return data as MatchSheetApprovalStatus;
    },
    onSuccess: async (_data, matchId) => {
      await queryClient.invalidateQueries({
        queryKey: ["match-sheet-approval-status", matchId],
      });
    },
  });
}

export interface MatchOfficial {
  id: string;
  full_name: string;
  license_level: string | null;
}

export interface EventMatch extends EventMatchRow {
  referee_1: MatchOfficial | null;
  referee_2: MatchOfficial | null;
  referee_3: MatchOfficial | null;
  timekeeper: MatchOfficial | null;
  match_commissioner: MatchOfficial | null;
}

export interface MatchSheet extends EventMatch {
  incidents: MatchIncidentRow[];
}

export type MatchCenterMatch = Pick<
  EventMatchRow,
  | "id"
  | "event_id"
  | "category_id"
  | "match_number"
  | "match_date"
  | "kickoff_time"
  | "team_a_name"
  | "team_b_name"
  | "score_a"
  | "score_b"
  | "status"
>;

export type MatchCenterIncident = Pick<
  MatchIncidentRow,
  "id" | "match_id" | "minute" | "team" | "player_name" | "incident_type_code"
>;

export interface PublicMatchCenterSnapshot {
  matches: MatchCenterMatch[];
  incidents: MatchCenterIncident[];
}

export interface CreateEventMatchInput {
  eventId: string;
  matchNumber: number;
  stageRound: string;
  matchDate: string;
  kickoffTime: string;
  venueCourt: string;
  teamAName: string;
  teamBName: string;
  referee1Id: string | null;
  referee2Id: string | null;
  referee3Id: string | null;
  timekeeperId: string | null;
  matchCommissionerId: string | null;
}

export interface UpdateMatchOfficialsInput {
  eventId: string;
  matchId: string;
  referee1Id?: string | null;
  referee2Id?: string | null;
  referee3Id?: string | null;
  timekeeperId?: string | null;
  matchCommissionerId?: string | null;
}

export interface AddMatchIncidentInput {
  eventId: string;
  matchId: string;
  minute: number;
  teamName: string;
  team: "team_a" | "team_b";
  playerNumber: string;
  playerName: string;
  period: MatchPeriod;
  incidentType: MatchIncidentType;
  description: string;
  recordedBy: string;
  playerId?: string;
  teamId?: string;
}

export interface UpdateMatchIncidentInput extends Omit<AddMatchIncidentInput, "recordedBy"> {
  incidentId: string;
}

async function loadMatchSheet(matchId: string): Promise<MatchSheet | null> {
  const { data: match, error: matchError } = await matchSupabase
    .from("event_matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();

  if (matchError) throw matchError;
  if (!match) return null;

  const officialIds = [
    match.referee_1_id,
    match.referee_2_id,
    match.referee_3_id,
    match.timekeeper_id,
    match.match_commissioner_id,
  ].filter((id): id is string => Boolean(id));
  const officialQuery = officialIds.length > 0
    ? supabase
      .from("profiles")
      .select("id, full_name, license_level")
      .in("id", officialIds)
    : Promise.resolve({ data: [] as MatchOfficial[], error: null });

  const [incidentResult, officialResult] = await Promise.all([
    matchSupabase
      .from("match_incidents")
      .select("*")
      .eq("match_id", matchId)
      .order("minute", { ascending: true })
      .order("created_at", { ascending: true }),
    officialQuery,
  ]);

  if (incidentResult.error) throw incidentResult.error;
  if (officialResult.error) throw officialResult.error;

  const officialById = new Map<string, MatchOfficial>(
    (officialResult.data ?? []).map((official) => [official.id, official]),
  );
  const getOfficial = (id: string | null) => (id ? (officialById.get(id) ?? null) : null);

  return {
    ...match,
    referee_1: getOfficial(match.referee_1_id),
    referee_2: getOfficial(match.referee_2_id),
    referee_3: getOfficial(match.referee_3_id),
    timekeeper: getOfficial(match.timekeeper_id),
    match_commissioner: getOfficial(match.match_commissioner_id),
    incidents: incidentResult.data ?? [],
  };
}

export function useEventMatches(eventId: string, categoryId?: string) {
  return useQuery({
    queryKey: ["event-matches", eventId, categoryId ?? null],
    queryFn: async () => {
      let query = matchSupabase
        .from("event_matches")
        .select("*")
        .eq("event_id", eventId);
      if (categoryId) query = query.eq("category_id", categoryId);
      const { data, error } = await query
        .order("match_date", { ascending: true })
        .order("kickoff_time", { ascending: true })
        .order("match_number", { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: Boolean(eventId),
  });
}

export function usePublicMatchCenter(eventId: string) {
  const queryClient = useQueryClient();
  const query = useQuery<PublicMatchCenterSnapshot>({
    queryKey: ["public-match-center", eventId],
    queryFn: async () => {
      const { data: matches, error: matchesError } = await matchSupabase
        .from("event_matches")
        .select("id, event_id, category_id, match_number, match_date, kickoff_time, team_a_name, team_b_name, score_a, score_b, status")
        .eq("event_id", eventId)
        .order("match_date", { ascending: true })
        .order("kickoff_time", { ascending: true })
        .order("match_number", { ascending: true });
      if (matchesError) throw matchesError;

      const matchRows = matches ?? [];
      const matchIds = matchRows.map((match) => match.id);
      if (matchIds.length === 0) return { matches: matchRows, incidents: [] };

      const { data: incidents, error: incidentsError } = await matchSupabase
        .from("match_incidents")
        .select("id, match_id, minute, team, player_name, incident_type_code")
        .in("match_id", matchIds)
        .order("minute", { ascending: true });
      if (incidentsError) throw incidentsError;

      return { matches: matchRows, incidents: incidents ?? [] };
    },
    enabled: Boolean(eventId),
  });

  useEffect(() => {
    if (!eventId) return;
    const channel = supabase
      .channel(`public-match-center-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "event_matches",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["public-match-center", eventId] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [eventId, queryClient]);

  return query;
}

export function useMatchSheet(matchId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["match-sheet", matchId],
    queryFn: () => loadMatchSheet(matchId),
    enabled: Boolean(matchId),
  });

  useEffect(() => {
    if (!matchId) return;
    const channel = supabase
      .channel(`match-sheet-${matchId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "event_matches",
          filter: `id=eq.${matchId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["match-sheet", matchId] });
          void queryClient.invalidateQueries({ queryKey: ["event-matches"] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "match_incidents",
          filter: `match_id=eq.${matchId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["match-sheet", matchId] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [matchId, queryClient]);

  return query;
}

export function useCreateEventMatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateEventMatchInput) => {
      const { data, error } = await matchSupabase
        .from("event_matches")
        .insert({
          event_id: input.eventId,
          match_number: input.matchNumber,
          stage_round: input.stageRound.trim() || null,
          match_date: input.matchDate,
          kickoff_time: input.kickoffTime,
          scheduled_kickoff: `${input.matchDate}T${input.kickoffTime.length === 5 ? `${input.kickoffTime}:00` : input.kickoffTime}+08:00`,
          venue_court: input.venueCourt.trim() || null,
          team_a_name: input.teamAName.trim(),
          team_b_name: input.teamBName.trim(),
          referee_1_id: input.referee1Id,
          referee_2_id: input.referee2Id,
          referee_3_id: input.referee3Id,
          timekeeper_id: input.timekeeperId,
          match_commissioner_id: input.matchCommissionerId,
        })
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, input) =>
      queryClient.invalidateQueries({ queryKey: ["event-matches", input.eventId] }),
  });
}

export function useUpdateMatchOfficials() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateMatchOfficialsInput) => {
      const { data, error } = await matchOfficialsRpcClient.rpc("assign_match_officials_rpc", {
        p_match_id: input.matchId,
        p_referee_1_id: input.referee1Id ?? null,
        p_referee_2_id: input.referee2Id ?? null,
        p_referee_3_id: input.referee3Id ?? null,
        p_timekeeper_id: input.timekeeperId ?? null,
        p_match_commissioner_id: input.matchCommissionerId ?? null,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["match-sheet", input.matchId] });
      void queryClient.invalidateQueries({ queryKey: ["event-matches", input.eventId] });
    },
  });
}

export function useUpdateMatchStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      eventId,
      matchId,
      status,
    }: {
      eventId: string;
      matchId: string;
      status: MatchStatus;
    }) => {
      const { data, error } = await matchSupabase
        .from("event_matches")
        .update({ status })
        .eq("id", matchId)
        .select("id")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["match-sheet", input.matchId] });
      void queryClient.invalidateQueries({ queryKey: ["event-matches", input.eventId] });
    },
  });
}

export function useUpdateMatchPeriod() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ matchId, period }: { matchId: string; period: MatchPeriod }) => {
      const { data, error } = await matchSupabase
        .from("event_matches")
        .update({ current_period: period })
        .eq("id", matchId)
        .select("id")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, input) =>
      queryClient.invalidateQueries({ queryKey: ["match-sheet", input.matchId] }),
  });
}

export function useAddMatchIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AddMatchIncidentInput) => {
      const validationError = validateMatchIncident(input);
      if (validationError) throw new Error(validationError);

      const { data, error } = await matchSupabase
        .from("match_incidents")
        .insert({
          match_id: input.matchId,
          minute: input.minute,
          team_name: input.teamName.trim(),
          team: input.team,
          player_number: input.playerNumber.trim() || null,
          player_name: input.playerName.trim() || null,
          period: input.period,
          incident_type: input.incidentType === "foul" ? "foul_accumulated" : input.incidentType,
          incident_type_code:
            input.incidentType === "foul_accumulated" ? "foul" : input.incidentType,
          description: input.description.trim() || null,
          notes: input.description.trim() || null,
          recorded_by: input.recordedBy,
          player_id: input.playerId ?? null,
          team_id: input.teamId ?? null,
          assist_player_id: null,
        })
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["match-sheet", input.matchId] });
      void queryClient.invalidateQueries({ queryKey: ["event-matches", input.eventId] });
    },
  });
}

export function useUpdateMatchIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateMatchIncidentInput) => {
      const { data, error } = await matchSupabase
        .from("match_incidents")
        .update({
          minute: input.minute,
          team_name: input.teamName.trim(),
          team: input.team,
          player_number: input.playerNumber.trim() || null,
          player_name: input.playerName.trim() || null,
          period: input.period,
          incident_type: input.incidentType === "foul" ? "foul_accumulated" : input.incidentType,
          incident_type_code:
            input.incidentType === "foul_accumulated" ? "foul" : input.incidentType,
          description: input.description.trim() || null,
          notes: input.description.trim() || null,
          player_id: input.playerId ?? null,
          team_id: input.teamId ?? null,
        })
        .eq("id", input.incidentId)
        .eq("match_id", input.matchId)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["match-sheet", input.matchId] });
      void queryClient.invalidateQueries({ queryKey: ["event-matches", input.eventId] });
      void queryClient.invalidateQueries({ queryKey: ["match-discipline", input.eventId, input.matchId] });
    },
  });
}

export function useDeleteMatchIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ incidentId, matchId }: { eventId: string; matchId: string; incidentId: string }) => {
      const { error } = await matchSupabase
        .from("match_incidents")
        .delete()
        .eq("id", incidentId)
        .eq("match_id", matchId);
      if (error) throw error;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["match-sheet", input.matchId] });
      void queryClient.invalidateQueries({ queryKey: ["event-matches", input.eventId] });
      void queryClient.invalidateQueries({ queryKey: ["match-discipline", input.eventId, input.matchId] });
    },
  });
}

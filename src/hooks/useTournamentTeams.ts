import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEventCategories } from "@/hooks/useEventCategories";
import {
  toTournamentEntryRpcArgs,
  type RegistrationRosterEntry,
  type TournamentOfficialRole,
} from "@/lib/tournamentRegistration";

export interface TournamentOfficial {
  role: TournamentOfficialRole;
  fullName: string;
  phone: string;
  idCardNumber?: string;
  licenseType?: string;
  licenseNumber?: string;
}

export interface SubmitTournamentEntryInput {
  eventId: string;
  categoryId: string;
  schoolId: string | null;
  clubId: string | null;
  afkRegencyId: string | null;
  teamName: string;
  managerName: string;
  managerPhone: string;
  officialColorPrimary: string;
  officialColorSecondary: string;
  roster: RegistrationRosterEntry[];
  officials: TournamentOfficial[];
}

export interface TournamentCategory {
  id: string;
  event_id: string;
  category_type: "SEKOLAH_SD" | "SEKOLAH_SMP" | "SEKOLAH_SMA" | "MAHASISWA" | "AKADEMI_USIA_DINI" | "KLUB_UMUM" | "KEJURDA_AFK";
  name: string;
  gender: "PUTRA" | "PUTRI" | "CAMPURAN";
  min_birth_date: string | null;
  max_birth_date: string | null;
  min_players: number;
  max_players: number;
  max_officials: number;
  max_teams: number;
  registration_deadline: string | null;
  is_active: boolean;
}

export interface TournamentTeam {
  id: string;
  event_id: string;
  category_id: string;
  school_id: string | null;
  club_id: string | null;
  afk_regency_id: string | null;
  team_name: string;
  manager_user_id: string;
  manager_name: string;
  manager_phone: string;
  official_color_primary: string;
  official_color_secondary: string;
  status: "DRAFT" | "SUBMITTED" | "NEEDS_REVISION" | "SCREENING_PASSED" | "OFFICIALLY_APPROVED" | "REJECTED";
  screening_notes: string | null;
}

interface QueryError {
  message: string;
}

interface TournamentQueryBuilder {
  select(columns: string): TournamentQueryBuilder;
  eq(column: string, value: unknown): TournamentQueryBuilder;
  in(column: string, values: readonly unknown[]): TournamentQueryBuilder;
  order(column: string, options?: { ascending?: boolean }): TournamentQueryBuilder;
  then<TResult1 = { data: unknown[] | null; error: QueryError | null }>(
    onfulfilled?: ((value: { data: unknown[] | null; error: QueryError | null }) => TResult1) | null,
  ): Promise<TResult1>;
}

interface TournamentMutationBuilder {
  insert(values: unknown): TournamentMutationBuilder;
  update(values: unknown): TournamentMutationBuilder;
  eq(column: string, value: unknown): TournamentMutationBuilder;
  select(columns?: string): TournamentMutationBuilder;
  maybeSingle(): Promise<{ data: unknown | null; error: QueryError | null }>;
  then<TResult1 = { data: unknown | null; error: QueryError | null }>(
    onfulfilled?: ((value: { data: unknown | null; error: QueryError | null }) => TResult1) | null,
  ): Promise<TResult1>;
}

interface TournamentClient {
  from(table: string): TournamentQueryBuilder & TournamentMutationBuilder;
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: QueryError | null }>;
}

const tournamentClient = supabase as unknown as TournamentClient;

export function useTournamentCategories(eventId: string) {
  const categories = useEventCategories(eventId);
  return {
    ...categories,
    data: categories.data?.filter((category) => category.is_registration_open),
  };
}

export function useSubmitTournamentEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SubmitTournamentEntryInput): Promise<Record<string, unknown>> => {
      const result = await tournamentClient.rpc("submit_tournament_entry_rpc", toTournamentEntryRpcArgs(input));
      if (result.error) throw new Error(result.error.message);
      if (!result.data || typeof result.data !== "object") throw new Error("Pendaftaran tidak berhasil diproses.");
      return result.data as Record<string, unknown>;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams", input.eventId] });
      void queryClient.invalidateQueries({ queryKey: ["event-categories", input.eventId] });
      void queryClient.invalidateQueries({ queryKey: ["my-organization-teams"] });
    },
  });
}

export function useTournamentTeams(eventId: string) {
  return useQuery({
    queryKey: ["tournament-teams", eventId],
    queryFn: async (): Promise<TournamentTeam[]> => {
      const query = tournamentClient
        .from("event_teams")
        .select("*")
        .eq("event_id", eventId);
      const result = await query;
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? []) as TournamentTeam[];
    },
    enabled: Boolean(eventId),
  });
}

export interface CreateTeamInput {
  event_id: string;
  category_id: string;
  school_id: string | null;
  club_id: string | null;
  afk_regency_id: string | null;
  team_name: string;
  manager_user_id: string;
  manager_name: string;
  manager_phone: string;
  official_color_primary: string;
  official_color_secondary: string;
}

export function useCreateTournamentTeam() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateTeamInput): Promise<TournamentTeam> => {
      const result = await tournamentClient
        .from("event_teams")
        .insert({ ...input, status: "DRAFT" })
        .select("*")
        .maybeSingle();
      if (result.error) throw new Error(result.error.message);
      if (!result.data) throw new Error("Tim tidak berhasil dibuat.");
      return result.data as TournamentTeam;
    },
    onSuccess: (_team, input) => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams", input.event_id] });
      void queryClient.invalidateQueries({ queryKey: ["event-categories", input.event_id] });
    },
  });
}

export interface TournamentRosterRow {
  id: string;
  team_id: string;
  player_id: string;
  jersey_number: number;
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  is_captain: boolean;
  screening_status: "ELIGIBLE" | "AGE_INVALID" | "AFFILIATION_INVALID" | "DUAL_REPRESENTATION" | "DOCUMENT_UNVERIFIED" | "SUSPENDED";
  screening_reason: string | null;
}

export interface RosterInput {
  team_id: string;
  player_id: string;
  jersey_number: number;
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  is_captain: boolean;
}

export type TournamentRosterSelection = RegistrationRosterEntry;

export function useTournamentRosters(teamId: string) {
  return useQuery({
    queryKey: ["tournament-rosters", teamId],
    queryFn: async (): Promise<TournamentRosterRow[]> => {
      const result = await tournamentClient
        .from("event_team_rosters")
        .select("*")
        .eq("team_id", teamId);
      const rows = await result;
      if (rows.error) throw new Error(rows.error.message);
      return (rows.data ?? []) as TournamentRosterRow[];
    },
    enabled: Boolean(teamId),
  });
}

export function useSaveTournamentRoster() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (rows: readonly RosterInput[]): Promise<void> => {
      if (!rows.length) throw new Error("Pilih minimal satu pemain.");
      const result = await tournamentClient
        .from("event_team_rosters")
        .insert(rows);
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
      void queryClient.invalidateQueries({ queryKey: ["event-categories"] });
    },
  });
}

export function useUpdateTournamentTeamStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { teamId: string; status: "OFFICIALLY_APPROVED" | "REJECTED" | "NEEDS_REVISION"; note?: string }): Promise<void> => {
      const result = await tournamentClient
        .from("event_teams")
        .update({ status: input.status, screening_notes: input.note ?? null })
        .eq("id", input.teamId);
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
      void queryClient.invalidateQueries({ queryKey: ["event-categories"] });
    },
  });
}

export function useRunTournamentScreening() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (teamId: string): Promise<unknown> => {
      const result = await tournamentClient.rpc("validate_team_roster_screening", { p_team_id: teamId });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
    },
  });
}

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
  crossRegionPermitUrl?: string | null;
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
  registration_fee: number;
  is_active: boolean;
}

export interface TournamentTeam {
  id: string;
  event_id: string;
  category_id: string;
  school_id: string | null;
  club_id: string | null;
  afk_regency_id: string | null;
  origin_regency_id?: string | null;
  team_name: string;
  manager_user_id: string;
  manager_name: string;
  manager_phone: string;
  official_color_primary: string;
  official_color_secondary: string;
  status: "DRAFT" | "SUBMITTED" | "NEEDS_REVISION" | "SCREENING_PASSED" | "OFFICIALLY_APPROVED" | "REJECTED";
  screening_notes: string | null;
  payment_status: "UNPAID" | "PENDING_VERIFICATION" | "PAID" | "WAIVED";
  payment_proof_url: string | null;
  payment_notes: string | null;
  payment_verified_at: string | null;
  payment_verified_by: string | null;
  roster_locked: boolean;
  roster_locked_at: string | null;
  roster_locked_by: string | null;
  screening_verified_at: string | null;
  screening_verified_by: string | null;
}

export interface EventScreeningStats {
  total_teams: number;
  pending_screening: number;
  needs_revision: number;
  approved_teams: number;
  paid_teams: number;
  unpaid_teams: number;
  locked_teams: number;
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
      void queryClient.invalidateQueries({ queryKey: ["organization-teams"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-competitions"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-competition-detail"] });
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
  player: {
    id: string;
    full_name: string;
    date_of_birth: string;
    age_years: number;
    photo_url: string | null;
    barcode_value: string;
    nisn: string | null;
    primary_position: string | null;
    verification_status: string;
  } | null;
  documents: Array<{
    id: string;
    document_type: string;
    document_number: string | null;
    file_url: string;
    is_valid: boolean | null;
    notes: string | null;
  }>;
  academic_history: Array<{
    tier: string;
    institution_name: string;
    student_id_number: string | null;
    is_current: boolean;
    status: string;
  }>;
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
      const result = await tournamentClient.rpc("get_team_screening_details_rpc", { p_team_id: teamId });
      if (result.error) throw new Error(result.error.message);
      const data = result.data as { roster?: TournamentRosterRow[] } | null;
      return data?.roster ?? [];
    },
    enabled: Boolean(teamId),
  });
}

function useScreeningMutation<TInput>(rpcName: string, mapArgs: (input: TInput) => Record<string, unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: TInput): Promise<unknown> => {
      const result = await tournamentClient.rpc(rpcName, mapArgs(input));
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-rosters"] });
      void queryClient.invalidateQueries({ queryKey: ["event-screening-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["event-categories"] });
    },
  });
}

export function useVerifyTeamPayment() {
  return useScreeningMutation(
    "verify_team_payment_rpc",
    (input: { teamId: string; paymentStatus: TournamentTeam["payment_status"]; notes?: string | null }) => ({
      p_team_id: input.teamId,
      p_payment_status: input.paymentStatus,
      p_notes: input.notes ?? null,
    }),
  );
}

export type ScreeningVerdictStatus = TournamentRosterRow["screening_status"];

export interface PlayerScreeningVerdict {
  roster_id: string;
  screening_status: ScreeningVerdictStatus;
  screening_reason: string | null;
}

export function useVerifyTeamScreening() {
  return useScreeningMutation(
    "verify_team_screening_rpc",
    (input: { teamId: string; status: "OFFICIALLY_APPROVED" | "NEEDS_REVISION" | "REJECTED"; notes?: string | null; playerVerdicts?: PlayerScreeningVerdict[] }) => ({
      p_team_id: input.teamId,
      p_status: input.status,
      p_notes: input.notes ?? null,
      p_player_verdicts: input.playerVerdicts ?? [],
    }),
  );
}

export function useLockTeamRoster() {
  return useScreeningMutation(
    "lock_team_roster_rpc",
    (input: { teamId: string; locked: boolean }) => ({ p_team_id: input.teamId, p_locked: input.locked }),
  );
}

export function useEventScreeningStats(eventId: string) {
  return useQuery({
    queryKey: ["event-screening-stats", eventId],
    queryFn: async (): Promise<EventScreeningStats> => {
      const result = await tournamentClient.rpc("get_event_screening_stats_rpc", { p_event_id: eventId });
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? {}) as EventScreeningStats;
    },
    enabled: Boolean(eventId),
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

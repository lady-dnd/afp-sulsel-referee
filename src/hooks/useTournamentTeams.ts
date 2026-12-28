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

export interface TournamentRegistrationCandidate {
  candidate_id: string;
  event_id: string;
  event_name: string;
  event_date: string;
  start_date: string | null;
  end_date: string | null;
  location: string | null;
  requires_cross_region_letter: boolean;
  category_id: string;
  category_name: string;
  category_type: string;
  team_name: string;
  candidate_status: "PENDING";
  max_teams: number;
  registered_teams: number;
  slots_remaining: number;
  registration_fee: number;
  deposit_amount_due: number;
  registration_deadline: string | null;
  created_at: string;
}

export interface TournamentRegistrationTeamSummary {
  team_id: string;
  event_id: string;
  event_name: string;
  event_date: string;
  start_date: string | null;
  end_date: string | null;
  event_status: string;
  group_name: string | null;
  category_id: string;
  category_name: string;
  team_name: string;
  team_status: string;
  is_approved: boolean;
  screening_notes: string | null;
  registration_state?: "CONFIRMED" | "WITHDRAWN" | "REJECTED";
  roster_count: number;
  deposit_amount_due: number;
  deposit_due_at: string | null;
  deposit_status: string;
  deposit_proof_path: string | null;
  withdrawal_review_status: string | null;
}

export interface ManagerTournamentTeam {
  team_id: string;
  event_id: string;
  event_name: string;
  event_date: string;
  event_location: string | null;
  category_id: string;
  category_name: string;
  category_type: string;
  min_players: number;
  max_players: number;
  max_officials: number;
  team_name: string;
  team_status: TournamentTeam["status"];
  registration_state: "CONFIRMED" | "WITHDRAWN" | "REJECTED";
  registration_fee: number;
  deposit_amount_due: number;
  deposit_due_at: string | null;
  deposit_status: "NOT_REQUIRED" | "UNPAID" | "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED";
  deposit_proof_path: string | null;
  screening_notes: string | null;
  roster_locked: boolean;
  school_id: string | null;
  club_id: string | null;
}

export interface ManagerTournamentRosterPlayer {
  roster_id: string;
  player_id: string;
  full_name: string;
  primary_position: string | null;
  jersey_number: number;
  player_position: RegistrationRosterEntry["position"];
  is_captain: boolean;
}

export interface ManagerRosterCandidate {
  id: string;
  full_name: string;
  primary_position: string | null;
  age_eligible: boolean;
}

export interface TournamentDepositSubmission {
  id: string;
  team_id: string;
  amount: number;
  proof_path: string;
  status: "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" | "CANCELLED";
  uploaded_by: string;
  uploaded_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes?: string | null;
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
  total_registered_teams?: number;
  slots_remaining?: number;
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
  group_name?: string | null;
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
  registration_state?: "CONFIRMED" | "WITHDRAWN" | "REJECTED";
  registration_origin?: "SELF_SERVICE" | "ORGANIZER_INVITE";
  registration_fee_snapshot?: number;
  registration_deadline_snapshot?: string | null;
  deposit_amount_due?: number;
  deposit_due_at?: string | null;
  created_at?: string;
  deposit_status?: "NOT_REQUIRED" | "UNPAID" | "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED";
  deposit_proof_path?: string | null;
  cross_region_permit_url?: string | null;
  withdrawal_reason?: string | null;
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

export interface TournamentRegistrationEntity {
  entity_type: "school" | "club";
  entity_id: string;
  name: string;
  kabupaten_kota_id: string;
  is_verified: true;
}

export interface TournamentRegistrationPlayer {
  id: string;
  full_name: string;
  primary_position: string | null;
  age_eligible: boolean;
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

export function useTournamentCategories(eventId: string, includeFullCategories = false) {
  const categories = useEventCategories(eventId);
  return {
    ...categories,
    data: categories.data?.filter((category) => includeFullCategories
      ? category.is_active && (!category.registration_deadline || category.registration_deadline >= new Date().toISOString())
      : category.is_registration_open),
  };
}

export function useCreateTournamentRegistrationCandidate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      eventId: string;
      categoryId: string;
      schoolId: string | null;
      clubId: string | null;
      teamName: string;
    }): Promise<Record<string, unknown>> => {
      const result = await tournamentClient.rpc("create_tournament_registration_candidate_rpc", {
        p_event_id: input.eventId,
        p_category_id: input.categoryId,
        p_school_id: input.schoolId,
        p_club_id: input.clubId,
        p_team_name: input.teamName,
      });
      if (result.error) throw new Error(result.error.message);
      if (!result.data || typeof result.data !== "object") throw new Error("Calon tim tidak berhasil dibuat.");
      return result.data as Record<string, unknown>;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: ["event-categories", input.eventId] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams", input.eventId] });
    },
  });
}

export function useMyTournamentRegistrationCandidates(entityType: "school" | "club" | undefined, entityId: string | undefined) {
  return useQuery({
    queryKey: ["tournament-registration-candidates", entityType, entityId],
    enabled: Boolean(entityType && entityId),
    queryFn: async (): Promise<TournamentRegistrationCandidate[]> => {
      if (!entityType || !entityId) return [];
      const result = await tournamentClient.rpc("get_my_tournament_registration_candidates_rpc", {
        p_entity_type: entityType,
        p_entity_id: entityId,
      });
      if (result.error) throw new Error(result.error.message);
      if (result.data !== null && !Array.isArray(result.data)) throw new Error("Undangan calon tim tidak valid.");
      return (result.data ?? []) as TournamentRegistrationCandidate[];
    },
  });
}

export function useRespondToTournamentRegistrationCandidate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      candidateId: string;
      accept: boolean;
      managerName?: string;
      managerPhone?: string;
      crossRegionPermitUrl?: string | null;
    }): Promise<Record<string, unknown>> => {
      const result = await tournamentClient.rpc("respond_tournament_registration_candidate_rpc", {
        p_candidate_id: input.candidateId,
        p_accept: input.accept,
        p_manager_name: input.managerName ?? null,
        p_manager_phone: input.managerPhone ?? null,
        p_official_color_primary: "Merah",
        p_official_color_secondary: "Putih",
        p_cross_region_permit_url: input.crossRegionPermitUrl ?? null,
      });
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? {}) as Record<string, unknown>;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-registration-candidates"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-tournament-registration-teams"] });
      void queryClient.invalidateQueries({ queryKey: ["event-categories"] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
    },
  });
}

export function useMyTournamentRegistrationTeams(entityType: "school" | "club" | undefined, entityId: string | undefined) {
  return useQuery({
    queryKey: ["organization-tournament-registration-teams", entityType, entityId],
    enabled: Boolean(entityType && entityId),
    queryFn: async (): Promise<TournamentRegistrationTeamSummary[]> => {
      if (!entityType || !entityId) return [];
      const result = await tournamentClient.rpc("get_my_tournament_registration_teams_rpc", {
        p_entity_type: entityType,
        p_entity_id: entityId,
      });
      if (result.error) throw new Error(result.error.message);
      if (result.data !== null && !Array.isArray(result.data)) throw new Error("Daftar tim turnamen tidak valid.");
      return (result.data ?? []) as TournamentRegistrationTeamSummary[];
    },
  });
}

export function useManagerTournamentTeam(teamId: string) {
  return useQuery({
    queryKey: ["manager-tournament-team", teamId],
    enabled: Boolean(teamId),
    queryFn: async (): Promise<ManagerTournamentTeam> => {
      const result = await tournamentClient.rpc("get_manager_tournament_team_rpc", { p_team_id: teamId });
      if (result.error) throw new Error(result.error.message);
      if (!result.data || typeof result.data !== "object") throw new Error("Data tim tidak tersedia.");
      return result.data as ManagerTournamentTeam;
    },
  });
}

export function useManagerTournamentRoster(teamId: string) {
  return useQuery({
    queryKey: ["manager-tournament-roster", teamId],
    enabled: Boolean(teamId),
    queryFn: async (): Promise<ManagerTournamentRosterPlayer[]> => {
      const result = await tournamentClient.rpc("get_manager_tournament_roster_rpc", { p_team_id: teamId });
      if (result.error) throw new Error(result.error.message);
      if (result.data !== null && !Array.isArray(result.data)) throw new Error("Roster tim tidak valid.");
      return (result.data ?? []) as ManagerTournamentRosterPlayer[];
    },
  });
}

export function useTeamJerseyLocks(teamId: string) {
  return useQuery({
    queryKey: ["team-jersey-locks", teamId],
    enabled: Boolean(teamId),
    queryFn: async (): Promise<Array<{ player_id: string; jersey_number: number; locked_at: string }>> => {
      const result = await tournamentClient.rpc("get_team_jersey_locks_rpc", { p_team_id: teamId });
      if (result.error) throw new Error(result.error.message);
      if (result.data !== null && !Array.isArray(result.data)) throw new Error("Data kunci nomor punggung tidak valid.");
      return (result.data ?? []) as Array<{ player_id: string; jersey_number: number; locked_at: string }>;
    },
  });
}

export function useManagerTeamRosterCandidates(teamId: string, search: string, isEditable = true) {
  return useQuery({
    queryKey: ["manager-team-roster-candidates", teamId, search],
    enabled: Boolean(teamId) && isEditable,
    queryFn: async (): Promise<ManagerRosterCandidate[]> => {
      const result = await tournamentClient.rpc("get_manager_team_roster_candidates_rpc", {
        p_team_id: teamId,
        p_search: search.trim() || null,
      });
      if (result.error) throw new Error(result.error.message);
      if (result.data !== null && !Array.isArray(result.data)) throw new Error("Pilihan pemain tidak valid.");
      return (result.data ?? []) as ManagerRosterCandidate[];
    },
  });
}

export function useSaveManagerTournamentRoster() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { teamId: string; roster: readonly RegistrationRosterEntry[] }): Promise<unknown> => {
      const result = await tournamentClient.rpc("save_manager_tournament_roster_rpc", {
        p_team_id: input.teamId,
        p_roster: input.roster.map((player) => ({
          player_id: player.playerId,
          jersey_number: player.jerseyNumber,
          position: player.position,
          is_captain: player.isCaptain,
        })),
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: ["manager-tournament-team", input.teamId] });
      void queryClient.invalidateQueries({ queryKey: ["manager-tournament-roster", input.teamId] });
      void queryClient.invalidateQueries({ queryKey: ["team-jersey-locks", input.teamId] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
      void queryClient.invalidateQueries({ queryKey: ["event-categories"] });
    },
  });
}

export function useSaveManagerTournamentOfficialAssignments() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      teamId: string;
      officials: readonly { role: TournamentOfficialRole; officialId: string }[];
    }): Promise<unknown> => {
      const result = await tournamentClient.rpc("save_manager_tournament_official_assignments_rpc", {
        p_team_id: input.teamId,
        p_officials: input.officials.map((official) => ({
          role: official.role,
          official_id: official.officialId,
        })),
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-officials", input.teamId] });
    },
  });
}

export function useSaveManagerTournamentOfficials() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { teamId: string; officials: readonly TournamentOfficial[] }): Promise<unknown> => {
      const result = await tournamentClient.rpc("save_manager_tournament_officials_rpc", {
        p_team_id: input.teamId,
        p_officials: input.officials.map((official) => ({
          role: official.role,
          full_name: official.fullName,
          phone: official.phone,
          id_card_number: official.idCardNumber ?? null,
          license_type: official.licenseType ?? null,
          license_number: official.licenseNumber ?? null,
        })),
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-officials", input.teamId] });
    },
  });
}

export function useSubmitTeamDepositProof() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { teamId: string; amount: number; proofPath: string }): Promise<unknown> => {
      const result = await tournamentClient.rpc("submit_team_deposit_proof_rpc", {
        p_team_id: input.teamId,
        p_amount: input.amount,
        p_proof_path: input.proofPath,
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: ["manager-tournament-team", input.teamId] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-deposit-submissions", input.teamId] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
    },
  });
}

export function useTournamentDepositSubmissions(teamId: string) {
  return useQuery({
    queryKey: ["tournament-deposit-submissions", teamId],
    enabled: Boolean(teamId),
    queryFn: async (): Promise<TournamentDepositSubmission[]> => {
      const result = await tournamentClient.from("event_team_deposit_submissions")
        .select("*")
        .eq("team_id", teamId)
        .order("uploaded_at", { ascending: false });
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? []) as TournamentDepositSubmission[];
    },
  });
}

export interface TournamentWithdrawalReview {
  id: string;
  team_id: string;
  amount: number;
  status: "PENDING_DECISION" | "RETAINED" | "REFUND_COMPLETED";
  requested_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_notes: string | null;
  refund_reference: string | null;
}

export function useTournamentWithdrawalReview(teamId: string) {
  return useQuery({
    queryKey: ["tournament-withdrawal-review", teamId],
    enabled: Boolean(teamId),
    queryFn: async (): Promise<TournamentWithdrawalReview | null> => {
      const result = await tournamentClient.from("event_team_withdrawal_reviews")
        .select("*")
        .eq("team_id", teamId);
      if (result.error) throw new Error(result.error.message);
      return ((result.data ?? [])[0] as TournamentWithdrawalReview | undefined) ?? null;
    },
  });
}

export function useReviewTeamDeposit() {
  return useScreeningMutation(
    "review_team_deposit_rpc",
    (input: { teamId: string; submissionId: string; approved: boolean; notes?: string | null }) => ({
      p_team_id: input.teamId,
      p_submission_id: input.submissionId,
      p_approved: input.approved,
      p_notes: input.notes ?? null,
    }),
  );
}

export function useWithdrawTournamentTeam() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { teamId: string; reason: string }): Promise<unknown> => {
      const result = await tournamentClient.rpc("withdraw_tournament_team_rpc", {
        p_team_id: input.teamId,
        p_reason: input.reason,
      });
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["organization-tournament-registration-teams"] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams"] });
      void queryClient.invalidateQueries({ queryKey: ["event-categories"] });
    },
  });
}

export function useResolveTournamentWithdrawalDeposit() {
  return useScreeningMutation(
    "resolve_tournament_withdrawal_deposit_rpc",
    (input: { teamId: string; decision: "RETAINED" | "REFUND_COMPLETED"; notes?: string | null; refundReference?: string | null }) => ({
      p_team_id: input.teamId,
      p_decision: input.decision,
      p_notes: input.notes ?? null,
      p_refund_reference: input.refundReference ?? null,
    }),
  );
}

export function useTournamentRegistrationEntities(
  eventId: string,
  categoryId: string,
  search: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["tournament-registration-entities", eventId, categoryId, search],
    enabled: Boolean(enabled && eventId && categoryId),
    queryFn: async (): Promise<TournamentRegistrationEntity[]> => {
      const result = await tournamentClient.rpc("get_event_registration_entities_rpc", {
        p_event_id: eventId,
        p_category_id: categoryId,
        p_search: search.trim() || null,
      });
      if (result.error) throw new Error(result.error.message);
      if (result.data !== null && !Array.isArray(result.data)) {
        throw new Error("Daftar organisasi peserta tidak valid.");
      }
      return (result.data ?? []).map((row) => ({
        ...(row as Omit<TournamentRegistrationEntity, "is_verified">),
        is_verified: true,
      }));
    },
  });
}

export function useTournamentRegistrationRoster(
  eventId: string,
  categoryId: string,
  entityType: "school" | "club" | undefined,
  entityId: string,
  search: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["tournament-registration-roster", eventId, categoryId, entityType, entityId, search],
    enabled: Boolean(enabled && eventId && categoryId && entityType && entityId),
    queryFn: async (): Promise<TournamentRegistrationPlayer[]> => {
      const result = await tournamentClient.rpc("get_event_registration_roster_rpc", {
        p_event_id: eventId,
        p_category_id: categoryId,
        p_entity_type: entityType,
        p_entity_id: entityId,
        p_search: search.trim() || null,
      });
      if (result.error) throw new Error(result.error.message);
      if (result.data !== null && !Array.isArray(result.data)) {
        throw new Error("Roster organisasi peserta tidak valid.");
      }
      return (result.data ?? []) as TournamentRegistrationPlayer[];
    },
  });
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

export function useSaveTournamentGroups() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      eventId: string;
      categoryId: string;
      groupCount: number;
      assignments: Array<{ team_id: string; group_name: string }>;
    }) => {
      const result = await tournamentClient.rpc("save_tournament_groups_rpc", {
        p_event_id: input.eventId,
        p_category_id: input.categoryId,
        p_group_count: input.groupCount,
        p_assignments: input.assignments,
      });
      if (result.error) throw new Error(result.error.message);
      if (!result.data || typeof result.data !== "object") throw new Error("Pembagian grup gagal disimpan.");
      return result.data as Record<string, unknown>;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-teams", input.eventId] });
    },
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

export function useTournamentRosters(teamId: string, enabled = true) {
  return useQuery({
    queryKey: ["tournament-rosters", teamId],
    queryFn: async (): Promise<TournamentRosterRow[]> => {
      const result = await tournamentClient.rpc("get_team_screening_details_rpc", { p_team_id: teamId });
      if (result.error) throw new Error(result.error.message);
      const data = result.data as { roster?: TournamentRosterRow[] } | null;
      return data?.roster ?? [];
    },
    enabled: Boolean(teamId && enabled),
  });
}

export interface EventPlayerBarcodeScreenResult {
  is_valid: boolean;
  message: string;
  player_name?: string;
  team_name?: string;
  jersey_number?: number;
}

export function useScreenEventPlayerBarcode(eventId: string) {
  return useMutation({
    mutationFn: async (barcode: string): Promise<EventPlayerBarcodeScreenResult> => {
      const result = await tournamentClient.rpc("screen_event_player_barcode_rpc", {
        p_event_id: eventId,
        p_barcode: barcode,
      });
      if (result.error) throw new Error(result.error.message);
      if (!result.data || typeof result.data !== "object") {
        throw new Error("Respons screening barcode tidak valid.");
      }
      const payload = result.data as Record<string, unknown>;
      if (typeof payload.is_valid !== "boolean" || typeof payload.message !== "string") {
        throw new Error("Respons screening barcode tidak valid.");
      }
      return {
        is_valid: payload.is_valid,
        message: payload.message,
        ...(typeof payload.player_name === "string" ? { player_name: payload.player_name } : {}),
        ...(typeof payload.team_name === "string" ? { team_name: payload.team_name } : {}),
        ...(typeof payload.jersey_number === "number" ? { jersey_number: payload.jersey_number } : {}),
      };
    },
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
      void queryClient.invalidateQueries({ queryKey: ["tournament-deposit-submissions"] });
      void queryClient.invalidateQueries({ queryKey: ["tournament-withdrawal-review"] });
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

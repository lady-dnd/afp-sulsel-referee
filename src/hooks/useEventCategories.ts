import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  calculateCategoryAvailability,
  type TournamentCategoryGender,
  type TournamentCategoryType,
} from "@/lib/tournamentCategoryUtils";

export interface EventCategory {
  id: string;
  event_id: string;
  category_type: TournamentCategoryType;
  name: string;
  gender: TournamentCategoryGender;
  min_birth_date: string | null;
  max_birth_date: string | null;
  min_players: number;
  max_players: number;
  max_officials: number;
  max_teams: number;
  registration_deadline: string | null;
  is_active: boolean;
  registration_fee: number;
  match_duration_minutes: number;
  extra_time_minutes: number;
  break_duration_minutes: number;
  yellow_card_fine: number | null;
  red_card_fine: number | null;
  description: string | null;
  total_registered_teams: number;
  approved_teams: number;
  pending_screening_teams: number;
  team_records_count: number;
  slots_remaining: number;
  is_registration_open: boolean;
  stats_available: boolean;
}

export interface EventCategoryWriteInput {
  category_type: TournamentCategoryType;
  name: string;
  gender: TournamentCategoryGender;
  min_birth_date: string | null;
  max_birth_date: string | null;
  min_players: number;
  max_players: number;
  max_officials: number;
  max_teams: number;
  registration_deadline: string | null;
  is_active: boolean;
  registration_fee: number;
  match_duration_minutes: number;
  extra_time_minutes: number;
  break_duration_minutes: number;
  yellow_card_fine: number;
  red_card_fine: number;
  description: string | null;
}

function sanitizeCategoryPayload(category: Partial<EventCategoryWriteInput>): Record<string, unknown> {
  const allowedKeys: (keyof EventCategoryWriteInput)[] = [
    "category_type", "name", "gender", "min_birth_date", "max_birth_date",
    "min_players", "max_players", "max_officials", "max_teams",
    "registration_deadline", "is_active", "registration_fee",
    "match_duration_minutes", "extra_time_minutes", "break_duration_minutes",
    "yellow_card_fine", "red_card_fine", "description",
  ];
  const payload: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (key in category) payload[key] = category[key];
  }
  return payload;
}

interface CategoryDatabaseError {
  message: string;
  code?: string;
}

interface CategoryQueryResult {
  data: unknown[] | null;
  error: CategoryDatabaseError | null;
}

interface CategoryMutationResult {
  data: unknown | null;
  error: CategoryDatabaseError | null;
}

interface CategorySelectQuery {
  select(columns: string): CategorySelectQuery;
  eq(column: string, value: unknown): CategorySelectQuery;
  then<TResult1 = CategoryQueryResult>(
    onfulfilled?: ((value: CategoryQueryResult) => TResult1) | null,
  ): Promise<TResult1>;
}

interface CategoryMutationQuery {
  insert(values: Record<string, unknown>): CategoryMutationQuery;
  update(values: Record<string, unknown>): CategoryMutationQuery;
  delete(): CategoryMutationQuery;
  eq(column: string, value: unknown): CategoryMutationQuery;
  select(columns?: string): CategoryMutationQuery;
  maybeSingle(): Promise<CategoryMutationResult>;
  then<TResult1 = CategoryMutationResult>(
    onfulfilled?: ((value: CategoryMutationResult) => TResult1) | null,
  ): Promise<TResult1>;
}

interface EventCategoryClient {
  from(table: string): CategorySelectQuery & CategoryMutationQuery;
  rpc(name: string, args: Record<string, unknown>): Promise<CategoryQueryResult>;
}

const categoryClient = supabase as unknown as EventCategoryClient;

function isMissingStatsRpc(error: CategoryDatabaseError): boolean {
  return error.code === "PGRST202"
    || error.code === "42883"
    || /get_event_categories_with_stats_rpc.*(not found|does not exist|schema cache)/i.test(error.message);
}

function normalizeCategory(row: Record<string, unknown>, statsAvailable: boolean): EventCategory {
  const maxTeams = Number(row.max_teams ?? 16);
  const totalRegisteredTeams = Number(row.total_registered_teams ?? 0);
  const availability = calculateCategoryAvailability(
    maxTeams,
    totalRegisteredTeams,
    row.is_active === true,
    typeof row.registration_deadline === "string" ? row.registration_deadline : null,
  );

  return {
    id: String(row.id),
    event_id: String(row.event_id),
    category_type: row.category_type as TournamentCategoryType,
    name: String(row.name ?? ""),
    gender: row.gender as TournamentCategoryGender,
    min_birth_date: typeof row.min_birth_date === "string" ? row.min_birth_date : null,
    max_birth_date: typeof row.max_birth_date === "string" ? row.max_birth_date : null,
    min_players: Number(row.min_players ?? 10),
    max_players: Number(row.max_players ?? 14),
    max_officials: Number(row.max_officials ?? 4),
    max_teams: maxTeams,
    registration_deadline: typeof row.registration_deadline === "string" ? row.registration_deadline : null,
    is_active: row.is_active === true,
    registration_fee: Number(row.registration_fee ?? 0),
    match_duration_minutes: Number(row.match_duration_minutes ?? 40),
    extra_time_minutes: Number(row.extra_time_minutes ?? 10),
    break_duration_minutes: Number(row.break_duration_minutes ?? 10),
    yellow_card_fine: row.yellow_card_fine == null ? null : Number(row.yellow_card_fine),
    red_card_fine: row.red_card_fine == null ? null : Number(row.red_card_fine),
    description: typeof row.description === "string" ? row.description : null,
    total_registered_teams: totalRegisteredTeams,
    approved_teams: Number(row.approved_teams ?? 0),
    pending_screening_teams: Number(row.pending_screening_teams ?? 0),
    team_records_count: Number(row.team_records_count ?? totalRegisteredTeams),
    slots_remaining: Number(row.slots_remaining ?? availability.slotsRemaining),
    is_registration_open: statsAvailable
      ? row.is_registration_open === true
      : availability.isRegistrationOpen,
    stats_available: statsAvailable,
  };
}

async function loadEventCategories(eventId: string): Promise<EventCategory[]> {
  const { data, error } = await categoryClient.rpc("get_event_categories_with_stats_rpc", {
    p_event_id: eventId,
  });

  if (!error) {
    return (data ?? []).map((row) => normalizeCategory(row as Record<string, unknown>, true));
  }
  if (!isMissingStatsRpc(error)) throw new Error(error.message);

  const fallback = await categoryClient
    .from("event_categories")
    .select("*")
    .eq("event_id", eventId);
  if (fallback.error) throw new Error(fallback.error.message);
  return (fallback.data ?? []).map((row) => normalizeCategory(row as Record<string, unknown>, false));
}

async function invalidateEventCategories(queryClient: ReturnType<typeof useQueryClient>, eventId: string) {
  await queryClient.invalidateQueries({ queryKey: ["event-categories", eventId] });
}

export function useEventCategories(eventId: string) {
  return useQuery({
    queryKey: ["event-categories", eventId],
    queryFn: () => loadEventCategories(eventId),
    enabled: Boolean(eventId),
  });
}

export function useCreateEventCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { eventId: string; category: EventCategoryWriteInput }) => {
      const { data, error } = await categoryClient
        .from("event_categories")
        .insert({ ...sanitizeCategoryPayload(input.category), event_id: input.eventId })
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Kategori tidak berhasil dibuat.");
      return data as EventCategory;
    },
    onSuccess: (_category, input) => invalidateEventCategories(queryClient, input.eventId),
  });
}

export function useUpdateEventCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { eventId: string; categoryId: string; updates: Partial<EventCategoryWriteInput> }) => {
      const { data, error } = await categoryClient
        .from("event_categories")
        .update(sanitizeCategoryPayload(input.updates))
        .eq("id", input.categoryId)
        .eq("event_id", input.eventId)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Kategori tidak ditemukan atau tidak dapat diperbarui.");
      return data as EventCategory;
    },
    onSuccess: (_category, input) => invalidateEventCategories(queryClient, input.eventId),
  });
}

export function useDeleteEventCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { eventId: string; categoryId: string }) => {
      const { error } = await categoryClient
        .from("event_categories")
        .delete()
        .eq("id", input.categoryId)
        .eq("event_id", input.eventId);
      if (error?.code === "23503") {
        throw new Error("Kategori sudah memiliki tim. Nonaktifkan kategori, jangan hapus.");
      }
      if (error) throw new Error(error.message);
    },
    onSuccess: (_result, input) => invalidateEventCategories(queryClient, input.eventId),
  });
}

export function useToggleCategoryStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { eventId: string; categoryId: string; isActive: boolean }) => {
      const { data, error } = await categoryClient
        .from("event_categories")
        .update({ is_active: input.isActive })
        .eq("id", input.categoryId)
        .eq("event_id", input.eventId)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Kategori tidak ditemukan atau tidak dapat diperbarui.");
      return data as EventCategory;
    },
    onSuccess: (_category, input) => invalidateEventCategories(queryClient, input.eventId),
  });
}
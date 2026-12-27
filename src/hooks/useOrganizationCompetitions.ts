import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { OrganizationCompetition } from "@/lib/organizationCompetition";

interface OrganizationCompetitionRpcClient {
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
}

const organizationCompetitionClient = supabase as unknown as OrganizationCompetitionRpcClient;

function normalizeCompetition(row: Record<string, unknown>): OrganizationCompetition {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    date: String(row.date),
    start_date: typeof row.start_date === "string" ? row.start_date : null,
    end_date: typeof row.end_date === "string" ? row.end_date : null,
    location: typeof row.location === "string" ? row.location : null,
    category: typeof row.category === "string" ? row.category : null,
    status: row.status === "SELESAI" ? "SELESAI" : "DISETUJUI",
    kabupaten_kota_id: typeof row.kabupaten_kota_id === "string" ? row.kabupaten_kota_id : null,
    kabupaten_kota_name: typeof row.kabupaten_kota_name === "string" ? row.kabupaten_kota_name : null,
    tournament_scope: (row.tournament_scope as OrganizationCompetition["tournament_scope"] ) ?? "LOKAL_KABUPATEN",
    allowed_regency_ids: Array.isArray(row.allowed_regency_ids)
      ? row.allowed_regency_ids.map((id) => String(id))
      : null,
    organization_region_id: typeof row.organization_region_id === "string" ? row.organization_region_id : null,
    organization_region_name: typeof row.organization_region_name === "string" ? row.organization_region_name : null,
    region_eligibility: (row.region_eligibility as OrganizationCompetition["region_eligibility"] ) ?? "UNKNOWN",
    region_eligibility_reason: typeof row.region_eligibility_reason === "string" ? row.region_eligibility_reason : "Wilayah belum dapat dinilai.",
    requires_cross_region_letter: row.requires_cross_region_letter === true,
    categories: Array.isArray(row.categories)
      ? row.categories as OrganizationCompetition["categories"]
      : [],
    is_registered: row.is_registered === true,
    registered_team_id: typeof row.registered_team_id === "string" ? row.registered_team_id : null,
    registration_state: typeof row.registration_state === "string" ? row.registration_state : null,
  };
}

export function useOrganizationCompetitions(input: {
  userId: string | undefined;
  entityType: "club" | "school" | undefined;
  entityId: string | undefined;
  regionId: string | null | undefined;
}) {
  const key = ["organization-competitions", input.userId, input.entityType, input.entityId, input.regionId];
  return useQuery({
    queryKey: key,
    enabled: Boolean(input.userId && input.entityType && input.entityId),
    staleTime: 30_000,
    queryFn: async (): Promise<OrganizationCompetition[]> => {
      const { data, error } = await organizationCompetitionClient.rpc("get_organization_competitions_rpc", {
        p_entity_type: input.entityType,
        p_entity_id: input.entityId,
      });
      if (error) throw new Error(error.message);
      if (data !== null && !Array.isArray(data)) throw new Error("Data kompetisi organisasi tidak valid.");
      return (data ?? []).map((row) => normalizeCompetition(row as Record<string, unknown>));
    },
  });
}

export function useOrganizationCompetitionDetail(input: {
  userId: string | undefined;
  entityType: "club" | "school" | undefined;
  entityId: string | undefined;
  eventId: string | undefined;
}) {
  return useQuery({
    queryKey: ["organization-competition-detail", input.userId, input.entityType, input.entityId, input.eventId],
    enabled: Boolean(input.userId && input.entityType && input.entityId && input.eventId),
    staleTime: 30_000,
    queryFn: async (): Promise<OrganizationCompetition | null> => {
      const { data, error } = await organizationCompetitionClient.rpc("get_organization_competition_detail_rpc", {
        p_event_id: input.eventId,
      });
      if (error) throw new Error(error.message);
      if (data !== null && !Array.isArray(data)) throw new Error("Data detail kompetisi tidak valid.");
      const first = Array.isArray(data) ? data[0] : null;
      return first ? normalizeCompetition(first as Record<string, unknown>) : null;
    },
  });
}

export function useOrganizerTournamentRegistrationContext(input: {
  userId: string | undefined;
  eventId: string | undefined;
  enabled: boolean;
}) {
  return useQuery({
    queryKey: ["organizer-tournament-registration-context", input.userId, input.eventId],
    enabled: Boolean(input.enabled && input.userId && input.eventId),
    staleTime: 30_000,
    queryFn: async (): Promise<OrganizationCompetition | null> => {
      const { data, error } = await organizationCompetitionClient.rpc(
        "get_event_tournament_registration_context_rpc",
        { p_event_id: input.eventId },
      );
      if (error) throw new Error(error.message);
      if (data !== null && !Array.isArray(data)) {
        throw new Error("Konteks pendaftaran penyelenggara tidak valid.");
      }
      const first = Array.isArray(data) ? data[0] : null;
      return first ? normalizeCompetition(first as Record<string, unknown>) : null;
    },
  });
}

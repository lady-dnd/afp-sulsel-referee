import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { PlayerRow } from "@/integrations/supabase/playerTypes";
import { useMyManagedEntities } from "@/hooks/useOrganizations";
import { useAuth } from "@/contexts/AuthContext";

interface SquadQueryResult<Row> {
  data: Row[] | null;
  error: { message: string } | null;
}

interface SquadQueryBuilder<Row> extends PromiseLike<SquadQueryResult<Row>> {
  select(columns: string): SquadQueryBuilder<Row>;
  eq(column: string, value: unknown): SquadQueryBuilder<Row>;
  in(column: string, values: string[]): SquadQueryBuilder<Row>;
  order(column: string): Promise<SquadQueryResult<Row>>;
}

interface SquadQueryClient {
  from(table: "players"): SquadQueryBuilder<PlayerRow>;
  from(table: "player_club_affiliations" | "player_academic_history"): SquadQueryBuilder<{ player_id: string }>;
}

const squadClient = supabase as unknown as SquadQueryClient;

export function useOrganizationSquad(
  entityType: "club" | "school" | "region" | undefined,
  entityId: string | undefined,
  includeUnverified = false,
) {
  const managedEntities = useMyManagedEntities();
  const { role, kabupatenKotaId, isAdminProvinsi } = useAuth();
  const isManagedEntity =
    entityType === "region"
      ? Boolean(
          entityId &&
          (isAdminProvinsi() || (role === "admin_kab_kota" && kabupatenKotaId === entityId)),
        )
      : Boolean(
          entityType &&
          entityId &&
          managedEntities.data?.some(
            (entity) =>
              entity.entity_type === entityType &&
              entity.entity_id === entityId &&
              entity.is_verified,
          ),
        );

  return useQuery({
    queryKey: ["organization-squad", entityType, entityId, includeUnverified],
    enabled: Boolean(entityType && entityId && isManagedEntity),
    queryFn: async (): Promise<PlayerRow[]> => {
      if (!entityType || !entityId || !isManagedEntity) return [];

      if (entityType === "region") {
        const players = await squadClient
          .from("players")
          .select("*")
          .eq("verification_status", "verified")
          .eq("kabupaten_kota_id", entityId)
          .order("full_name");
        if (players.error) throw players.error;
        return players.data ?? [];
      }

      if (entityType === "club") {
        const affiliations = await squadClient
          .from("player_club_affiliations")
          .select("player_id")
          .eq("club_id", entityId)
          .eq("is_active", true);
        if (affiliations.error) throw affiliations.error;
        const playerIds = [
          ...new Set((affiliations.data ?? []).map((row) => row.player_id)),
        ];
        if (!playerIds.length) return [];
        let query = squadClient.from("players").select("*").in("id", playerIds);
        if (!includeUnverified) query = query.eq("verification_status", "verified");
        const players = await query.order("full_name");
        if (players.error) throw players.error;
        return players.data ?? [];
      }

      const histories = await squadClient
        .from("player_academic_history")
        .select("player_id")
        .eq("school_id", entityId)
        .eq("is_current", true)
        .eq("status", "aktif");
      if (histories.error) throw histories.error;
      const playerIds = [...new Set((histories.data ?? []).map((row) => row.player_id))];
      if (!playerIds.length) return [];
      let query = squadClient.from("players").select("*").in("id", playerIds);
      if (!includeUnverified) query = query.eq("verification_status", "verified");
      const players = await query.order("full_name");
      if (players.error) throw players.error;
      return players.data ?? [];
    },
  });
}

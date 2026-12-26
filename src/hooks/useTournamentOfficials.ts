import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TournamentOfficialRole } from "@/lib/tournamentRegistration";

export interface TournamentOfficialRow {
  id: string;
  team_id: string;
  official_id: string | null;
  role: TournamentOfficialRole;
  full_name: string;
  phone: string;
  id_card_number: string | null;
  license_type: string | null;
  license_number: string | null;
  created_at: string;
}

interface OfficialsQueryResult {
  data: unknown[] | null;
  error: { message: string } | null;
}

interface OfficialsQueryBuilder extends PromiseLike<OfficialsQueryResult> {
  select(columns: string): OfficialsQueryBuilder;
  eq(column: string, value: unknown): OfficialsQueryBuilder;
  order(column: string, options?: { ascending?: boolean }): OfficialsQueryBuilder;
}

interface OfficialsClient {
  from(table: string): OfficialsQueryBuilder;
}

const officialsClient = supabase as unknown as OfficialsClient;

export function useTournamentOfficials(teamId: string, enabled = true) {
  return useQuery({
    queryKey: ["tournament-officials", teamId],
    queryFn: async (): Promise<TournamentOfficialRow[]> => {
      const result = await officialsClient.from("event_team_officials")
        .select("id,team_id,official_id,role,full_name,phone,id_card_number,license_type,license_number,created_at")
        .eq("team_id", teamId)
        .order("created_at", { ascending: true });
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? []) as TournamentOfficialRow[];
    },
    enabled: Boolean(teamId && enabled),
  });
}
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  type PublicEvent,
  type PublicRegion,
} from "@/lib/publicCalendar";

// Legacy public calendar RPC is not included in the newly generated schema.
// Keep its explicit, read-only contract without widening access to events.
type PublicCalendarDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions"> & {
    Functions: Database["public"]["Functions"] & {
      get_public_events: {
        Args: Record<PropertyKey, never>;
        Returns: Array<Omit<PublicEvent, "kabupaten_kota"> & { kabupaten_kota_name: string | null }>;
      };
    };
  };
};
const publicCalendarClient = supabase as unknown as SupabaseClient<PublicCalendarDatabase>;

export function usePublicEvents() {
  return useQuery({
    queryKey: ["public-events"],
    queryFn: async (): Promise<PublicEvent[]> => {
      const { data, error } = await publicCalendarClient.rpc("get_public_events");

      if (error) throw error;
      if (data !== null && !Array.isArray(data)) throw new Error("Data kalender event tidak valid.");

      return (data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        date: row.date,
        start_date: row.start_date,
        end_date: row.end_date,
        location: row.location,
        category: row.category,
        status: (row.status ?? "DIAJUKAN") as PublicEvent["status"],
        kabupaten_kota_id: row.kabupaten_kota_id,
        kabupaten_kota:
          row.kabupaten_kota_id && row.kabupaten_kota_name
            ? { id: row.kabupaten_kota_id, name: row.kabupaten_kota_name }
            : null,
      }));
    },
    staleTime: 60_000,
  });
}

export function usePublicRegions() {
  return useQuery({
    queryKey: ["public-kabupaten-kota"],
    queryFn: async (): Promise<PublicRegion[]> => {
      const { data, error } = await supabase
        .from("kabupaten_kota")
        .select("id, name")
        .order("name", { ascending: true });

      if (error) throw error;
      return data ?? [];
    },
    staleTime: 10 * 60_000,
  });
}
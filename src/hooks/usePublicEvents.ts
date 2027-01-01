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
        Returns: Array<Omit<PublicEvent, "kabupaten_kota"> & {
        kabupaten_kota_name: string | null;
        flyer_path: string | null;
        has_flyer: boolean;
        registration_open_count: number;
      }>;
      };
    };
  };
};
const publicCalendarClient = supabase as unknown as SupabaseClient<PublicCalendarDatabase>;

export function usePublicEvents() {
  return useQuery({
    queryKey: ["public-events"],
    queryFn: async (): Promise<PublicEvent[]> => {
      const calendarRpc = publicCalendarClient as unknown as {
        rpc: (name: "get_public_events") => PromiseLike<{ data: Array<Omit<PublicEvent, "kabupaten_kota"> & { kabupaten_kota_name: string | null; flyer_path: string | null; has_flyer: boolean; registration_open_count: number }> | null; error: { message?: string } | null }>;
      };
      const { data, error } = await calendarRpc.rpc("get_public_events");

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
        flyer_path: row.flyer_path ?? null,
        has_flyer: row.has_flyer === true,
        registration_open_count: row.registration_open_count ?? 0,
      }));
    },
    staleTime: 60_000,
  });
}

export interface PublicEventCategory {
  id: string;
  name: string;
  gender: string | null;
  max_teams: number | null;
  registration_fee: number | null;
  registration_deadline: string | null;
  is_active: boolean;
  registered_teams_count: number;
}

export interface PublicEventDetail extends Omit<PublicEvent, "kabupaten_kota"> {
  kabupaten_kota_name: string | null;
  public_description: string | null;
  categories: PublicEventCategory[];
}

export function getPublicEventFlyerUrl(event: { id: string; flyer_path?: string | null; has_flyer?: boolean }): string | null {
  if (!event.has_flyer && !event.flyer_path) return null;
  if (event.flyer_path) {
    return `/api/public/event-flyer/${event.id}?v=${encodeURIComponent(event.flyer_path)}`;
  }
  return `/api/public/event-flyer/${event.id}`;
}

export function usePublicEventDetail(eventId: string | undefined) {
  return useQuery({
    queryKey: ["public-event-detail", eventId],
    enabled: Boolean(eventId),
    queryFn: async (): Promise<PublicEventDetail | null> => {
      const rpc = supabase as unknown as {
        rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: PublicEventDetail[] | null; error: { message?: string } | null }>;
      };
      const { data, error } = await rpc.rpc("get_public_event_detail", { p_event_id: eventId });
      if (error) throw new Error(error.message);
      return data?.[0] ?? null;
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
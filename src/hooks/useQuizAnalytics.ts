import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export type QuizAnalyticsFilters = {
  startAt?: string;
  endAt?: string;
  afkId?: string;
  licenseLevel?: string;
};

export function useQuizAnalytics(filters: QuizAnalyticsFilters = {}) {
  return useQuery({
    queryKey: ["quiz-analytics", filters],
    queryFn: async () => {
      const { data, error } = await db.rpc("quiz_admin_analytics_rpc", {
        p_start_at: filters.startAt ? new Date(filters.startAt).toISOString() : null,
        p_end_at: filters.endAt ? new Date(filters.endAt).toISOString() : null,
        p_kabupaten_kota_id: filters.afkId || null,
        p_license_level: filters.licenseLevel || null,
      });
      if (error) throw error;
      return data as any;
    },
  });
}

export function useQuizIndividualHistory(refereeId?: string) {
  return useQuery({
    queryKey: ["quiz-individual-history", refereeId || "own"],
    queryFn: async () => {
      const { data, error } = await db.rpc("quiz_individual_history_rpc", {
        p_referee_id: refereeId || null,
      });
      if (error) throw error;
      return data as any;
    },
  });
}

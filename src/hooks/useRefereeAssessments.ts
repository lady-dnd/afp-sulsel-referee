import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/contexts/AuthContext";
import { invokeServerTask } from "@/lib/server-tasks";
import {
  canEditRefereeAssessment,
  buildRefereeAssessmentNotificationMessage,
  type AssessmentScores,
} from "@/lib/refereeAssessment";
import { createNotification } from "@/hooks/useNotifications";

export type AssessmentDifficulty = "low" | "normal" | "high" | "critical";
export type AssessmentStatus = "draft" | "published";

export type RefereeAssessmentRow = AssessmentScores & {
  id: string;
  match_id: string;
  referee_id: string;
  assessor_id: string;
  final_score: number;
  difficulty_level: AssessmentDifficulty;
  positive_points: string | null;
  areas_for_improvement: string | null;
  incident_notes: string | null;
  status: AssessmentStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RefereePerformanceIndexRow = {
  referee_id: string;
  full_name: string;
  license_level: string | null;
  region_id: string | null;
  season_year: number;
  assessment_count: number;
  avg_final_score: number;
  avg_laws_application_score: number;
  avg_positioning_movement_score: number;
  avg_match_control_score: number;
  avg_teamwork_communication_score: number;
};

export type RefereeLeaderboardRow = {
  referee_id: string;
  full_name: string;
  license_level: string | null;
  region_id: string | null;
  region_name: string | null;
  assessment_count: number;
  avg_final_score: number;
  season_year: number;
  rank: number;
};

type AssessmentMatchRow = {
  id: string;
  event_id: string;
  match_number: number;
  match_date: string;
  team_a_name: string;
  team_b_name: string;
  referee_1_id: string | null;
  referee_2_id: string | null;
  referee_3_id: string | null;
  timekeeper_id: string | null;
  status: string;
};

type AssessmentMatchTable = {
  Row: AssessmentMatchRow;
  Insert: Partial<AssessmentMatchRow>;
  Update: Partial<AssessmentMatchRow>;
  Relationships: [];
};

type AssessmentTable = {
  Row: RefereeAssessmentRow;
  Insert: Omit<
    RefereeAssessmentRow,
    "id" | "final_score" | "created_at" | "updated_at" | "published_at"
  > & {
    id?: string;
    status?: AssessmentStatus;
  };
  Update: Partial<
    Omit<RefereeAssessmentRow, "id" | "match_id" | "referee_id" | "assessor_id" | "final_score">
  >;
  Relationships: [];
};

type AssessmentDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Views" | "Functions"> & {
    Tables: Database["public"]["Tables"] & {
      event_matches: AssessmentMatchTable;
      referee_assessments: AssessmentTable;
    };
    Views: Database["public"]["Views"] & {
      referee_performance_index: {
        Row: RefereePerformanceIndexRow;
        Relationships: [];
      };
    };
    Functions: Database["public"]["Functions"] & {
      get_referee_leaderboard: {
        Args: { p_region_id?: string | null; p_license_level?: string | null };
        Returns: RefereeLeaderboardRow[];
      };
    };
  };
};

const assessmentSupabase = supabase as unknown as SupabaseClient<AssessmentDatabase>;

export interface AssessmentMatchOption extends AssessmentMatchRow {
  event_name: string;
  referees: Array<{ id: string; full_name: string; license_level: string | null }>;
}

export interface RefereeAssessmentHistoryRow extends RefereeAssessmentRow {
  event_name: string;
  match_label: string;
  match_date: string;
  referee_role: string;
}

export interface SaveAssessmentInput extends AssessmentScores {
  assessmentId?: string;
  matchId: string;
  refereeId: string;
  assessorId: string;
  difficultyLevel: AssessmentDifficulty;
  positivePoints: string;
  areasForImprovement: string;
  incidentNotes: string;
  status: AssessmentStatus;
}

export function useRefereePerformanceIndex(refereeId?: string) {
  return useQuery({
    queryKey: ["referee-performance-index", refereeId],
    queryFn: async () => {
      let query = assessmentSupabase
        .from("referee_performance_index")
        .select("*")
        .order("season_year", { ascending: false });
      if (refereeId) query = query.eq("referee_id", refereeId);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    enabled: Boolean(refereeId),
  });
}

export function useAssessmentMatches() {
  return useQuery({
    queryKey: ["assessment-match-options"],
    queryFn: async (): Promise<AssessmentMatchOption[]> => {
      const { data: matches, error: matchError } = await assessmentSupabase
        .from("event_matches")
        .select(
          "id, event_id, match_number, match_date, team_a_name, team_b_name, status, referee_1_id, referee_2_id, referee_3_id, timekeeper_id",
        )
        .eq("status", "completed")
        .order("match_date", { ascending: false })
        .limit(500);
      if (matchError) throw matchError;
      if (!matches?.length) return [];

      const eventIds = [...new Set(matches.map((match) => match.event_id))];
      const refereeIds = [
        ...new Set(
          matches
            .flatMap((match) => [
              match.referee_1_id,
              match.referee_2_id,
              match.referee_3_id,
              match.timekeeper_id,
            ])
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const [eventResult, refereeResult] = await Promise.all([
        supabase.from("events").select("id, name").in("id", eventIds),
        refereeIds.length
          ? supabase.from("profiles").select("id, full_name, license_level").in("id", refereeIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (eventResult.error) throw eventResult.error;
      if (refereeResult.error) throw refereeResult.error;

      const eventNames = new Map<string, string>(
        (eventResult.data ?? []).map((event): [string, string] => [event.id, event.name]),
      );
      const referees = new Map<
        string,
        { id: string; full_name: string; license_level: string | null }
      >(
        (refereeResult.data ?? []).map((referee) => [referee.id, referee] as const),
      );
      return matches.map((match) => ({
        ...match,
        event_name: eventNames.get(match.event_id) ?? "Event",
        referees: [match.referee_1_id, match.referee_2_id, match.referee_3_id, match.timekeeper_id]
          .filter((id): id is string => Boolean(id))
          .map((id) => referees.get(id))
          .filter((referee): referee is NonNullable<typeof referee> => Boolean(referee)),
      }));
    },
  });
}

export function useExistingRefereeAssessment(matchId: string, refereeId: string) {
  return useQuery({
    queryKey: ["referee-assessment", matchId, refereeId],
    queryFn: async () => {
      const { data, error } = await assessmentSupabase
        .from("referee_assessments")
        .select("*")
        .eq("match_id", matchId)
        .eq("referee_id", refereeId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: Boolean(matchId && refereeId),
  });
}

export function useRefereeAssessmentHistory(refereeId?: string) {
  return useQuery({
    queryKey: ["referee-assessment-history", refereeId],
    queryFn: async (): Promise<RefereeAssessmentHistoryRow[]> => {
      if (!refereeId) return [];

      const { data: assessments, error: assessmentError } = await assessmentSupabase
        .from("referee_assessments")
        .select("*")
        .eq("referee_id", refereeId)
        .eq("status", "published")
        .order("published_at", { ascending: false });
      if (assessmentError) throw assessmentError;
      if (!assessments?.length) return [];

      const matchIds = [...new Set(assessments.map((assessment) => assessment.match_id))];
      const { data: matches, error: matchError } = await assessmentSupabase
        .from("event_matches")
        .select(
          "id, event_id, match_number, match_date, team_a_name, team_b_name, referee_1_id, referee_2_id, referee_3_id, timekeeper_id",
        )
        .in("id", matchIds);
      if (matchError) throw matchError;

      const eventIds = [...new Set((matches ?? []).map((match) => match.event_id))];
      const { data: events, error: eventError } = eventIds.length
        ? await supabase.from("events").select("id, name").in("id", eventIds)
        : { data: [], error: null };
      if (eventError) throw eventError;

      const matchesById = new Map((matches ?? []).map((match) => [match.id, match]));
      const eventNames = new Map<string, string>(
        (events ?? []).map((event): [string, string] => [event.id, event.name]),
      );

      return assessments.flatMap((assessment) => {
        const match = matchesById.get(assessment.match_id);
        if (!match) return [];

        const refereeRole = match.referee_1_id === refereeId
          ? "Wasit 1"
          : match.referee_2_id === refereeId
            ? "Wasit 2"
            : match.referee_3_id === refereeId
              ? "Wasit 3"
              : match.timekeeper_id === refereeId
                ? "Timekeeper"
                : "Petugas pertandingan";

        return [{
          ...assessment,
          event_name: eventNames.get(match.event_id) ?? "Event",
          match_label: `#${match.match_number} · ${match.team_a_name} vs ${match.team_b_name}`,
          match_date: match.match_date,
          referee_role: refereeRole,
        }];
      });
    },
    enabled: Boolean(refereeId),
  });
}

export function useRefereeAssessmentStats(assessorId?: string) {
  return useQuery({
    queryKey: ["referee-assessment-stats", assessorId],
    queryFn: async () => {
      if (!assessorId) return { total: 0, average: null as number | null };

      const { data, error } = await assessmentSupabase
        .from("referee_assessments")
        .select("id, final_score")
        .eq("assessor_id", assessorId)
        .eq("status", "published");
      if (error) throw error;

      const scores = (data ?? []).map((assessment) => assessment.final_score);
      return {
        total: scores.length,
        average: scores.length
          ? Number((scores.reduce((total, score) => total + score, 0) / scores.length).toFixed(1))
          : null,
      };
    },
    enabled: Boolean(assessorId),
  });
}

export function useSaveRefereeAssessment() {
  const queryClient = useQueryClient();
  const { isAdminProvinsi } = useAuth();

  return useMutation({
    mutationFn: async (input: SaveAssessmentInput) => {
      let wasPublished = false;
      if (input.assessmentId) {
        const { data: existing, error: existingError } = await assessmentSupabase
          .from("referee_assessments")
          .select("status")
          .eq("id", input.assessmentId)
          .maybeSingle();
        if (existingError) throw existingError;
        wasPublished = existing?.status === "published";
        if (existing && !canEditRefereeAssessment(existing.status, isAdminProvinsi())) {
          throw new Error("Penilaian yang telah diterbitkan terkunci.");
        }
      }

      const values = {
        laws_application_score: input.laws_application_score,
        positioning_movement_score: input.positioning_movement_score,
        match_control_score: input.match_control_score,
        teamwork_communication_score: input.teamwork_communication_score,
        difficulty_level: input.difficultyLevel,
        positive_points: input.positivePoints.trim() || null,
        areas_for_improvement: input.areasForImprovement.trim() || null,
        incident_notes: input.incidentNotes.trim() || null,
        status: input.status,
      };

      const result = input.assessmentId
        ? await assessmentSupabase
            .from("referee_assessments")
            .update(values)
            .eq("id", input.assessmentId)
            .select("*")
            .single()
        : await assessmentSupabase
            .from("referee_assessments")
            .insert({
              ...values,
              match_id: input.matchId,
              referee_id: input.refereeId,
              assessor_id: input.assessorId,
            })
            .select("*")
            .single();
      if (result.error) throw result.error;

      if (input.status === "published" && !wasPublished) {
        try {
          await createNotification({
            userId: input.refereeId,
            title: "Evaluasi Pertandingan Diterbitkan",
            message: buildRefereeAssessmentNotificationMessage(result.data.final_score),
            type: "assessment",
            action: "assessment_published",
            entityType: "referee_assessment",
            entityId: result.data.id,
          });
        } catch (error) {
          console.warn("Gagal mengirimkan notifikasi evaluasi:", error);
        }
      }

      return result.data;
    },
    onSuccess: (_assessment, input) => {
      void queryClient.invalidateQueries({
        queryKey: ["referee-assessment"],
      });
      void queryClient.invalidateQueries({ queryKey: ["referee-assessment-history", input.refereeId] });
      void queryClient.invalidateQueries({ queryKey: ["referee-performance-index"] });
      void queryClient.invalidateQueries({ queryKey: ["referee-leaderboard"] });
    },
  });
}

export function useRefereeLeaderboard(regionId: string, licenseLevel: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["referee-leaderboard", regionId, licenseLevel],
    queryFn: async () => {
      const { data, error } = await invokeServerTask<RefereeLeaderboardRow[]>(
        "referee-leaderboard",
        {
          body: { region_id: regionId || null, license_level: licenseLevel || null },
        },
      );
      if (error) throw error;
      return data ?? [];
    },
    enabled: Boolean(user),
  });
}

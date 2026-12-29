import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export type QuizPackage = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  sport: "football" | "futsal";
  competency_level: string | null;
  duration_minutes: number | null;
  passing_score: number;
  max_attempts: number | null;
  randomize_questions: boolean;
  randomize_answers: boolean;
  answer_review_mode: "none" | "after_submission" | "after_end";
  start_at: string | null;
  end_at: string | null;
  publication_status: "draft" | "published" | "archived";
  created_at: string;
};

export function useQuizPackages() {
  return useQuery({
    queryKey: ["quiz-packages"],
    queryFn: async () => {
      const { data, error } = await db.from("quiz_packages").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as QuizPackage[];
    },
  });
}

export function usePublishedQuizQuestions(sport: "football" | "futsal") {
  return useQuery({
    queryKey: ["quiz-published-questions", sport],
    queryFn: async () => {
      const { data, error } = await db
        .from("quiz_questions")
        .select("id,code,title,question_type,difficulty,question_category,sport,video_asset_id")
        .eq("publication_status", "published")
        .eq("sport", sport)
        .order("code", { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });
}

export function usePackageQuestions(packageId: string) {
  return useQuery({
    queryKey: ["quiz-package-questions", packageId],
    queryFn: async () => {
      const { data, error } = await db
        .from("quiz_package_questions")
        .select("id,question_id,sort_order,points,required")
        .eq("package_id", packageId)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: Boolean(packageId),
  });
}

export function useCreateQuizPackage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const { data, error } = await db.rpc("quiz_create_package_rpc", {
        p_code: input.code,
        p_title: input.title,
        p_description: input.description,
        p_sport: input.sport,
        p_competency_level: input.competencyLevel,
        p_duration_minutes: input.durationMinutes,
        p_passing_score: input.passingScore,
        p_max_attempts: input.maxAttempts,
        p_randomize_questions: input.randomizeQuestions,
        p_randomize_answers: input.randomizeAnswers,
        p_answer_review_mode: input.answerReviewMode,
        p_start_at: input.startAt,
        p_end_at: input.endAt,
      });
      if (error) throw error;
      return data as { id: string };
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-packages"] }),
  });
}

export function useUpdateQuizPackage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const { data, error } = await db.rpc("quiz_update_package_rpc", {
        p_package_id: input.id,
        p_title: input.title,
        p_description: input.description,
        p_competency_level: input.competencyLevel,
        p_duration_minutes: input.durationMinutes,
        p_passing_score: input.passingScore,
        p_max_attempts: input.maxAttempts,
        p_randomize_questions: input.randomizeQuestions,
        p_randomize_answers: input.randomizeAnswers,
        p_answer_review_mode: input.answerReviewMode,
        p_start_at: input.startAt,
        p_end_at: input.endAt,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-packages"] }),
  });
}

export function useSetPackageQuestions() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { packageId: string; questions: Array<{ question_id: string; points: number; required: boolean }> }) => {
      const { data, error } = await db.rpc("quiz_set_package_questions_rpc", {
        p_package_id: input.packageId,
        p_questions: input.questions,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (_, input) => client.invalidateQueries({ queryKey: ["quiz-package-questions", input.packageId] }),
  });
}

export function useQuizPackageAction(action: "publish" | "archive") {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (packageId: string) => {
      const rpcName = action === "publish" ? "quiz_publish_package_rpc" : "quiz_archive_package_rpc";
      const { data, error } = await db.rpc(rpcName, { p_package_id: packageId });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-packages"] }),
  });
}

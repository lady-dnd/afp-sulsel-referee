import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

const quizSupabase = supabase as any;

export interface LearningQuiz {
  id: string;
  material_id: string | null;
  title: string;
  description: string | null;
  time_limit_minutes: number | null;
  passing_score: number;
  max_attempts: number | null;
  shuffle_questions: boolean;
  shuffle_answers: boolean;
  is_published: boolean;
}

export interface LearningQuizQuestion {
  id: string;
  question_type: "multiple_choice" | "true_false" | "video_case";
  prompt: string;
  video_url: string | null;
  options: Array<{ id: string; text: string }> | string[];
  explanation: string | null;
  law_reference: string | null;
  sort_order: number;
}

export interface LearningQuizAttempt {
  id: string;
  quiz_id: string;
  score: number;
  passed: boolean;
  started_at: string;
  submitted_at: string | null;
  time_taken_seconds: number;
  answers: unknown;
}

export interface LearningQuizSubmitResult {
  attempt_id: string;
  score: number;
  passed: boolean;
  passing_score: number;
  review: Array<{
    question_id: string;
    correct: boolean;
    selected_answer?: string;
    correct_answer?: string;
    explanation?: string | null;
    law_reference?: string | null;
  }>;
}

export function useLearningQuizzes(materialId?: string) {
  return useQuery({
    queryKey: ["learning-quizzes", materialId],
    queryFn: async () => {
      let query = quizSupabase
        .from("learning_quizzes")
        .select("id, material_id, title, description, time_limit_minutes, passing_score, max_attempts, shuffle_questions, shuffle_answers, is_published")
        .eq("is_published", true)
        .order("created_at", { ascending: false });
      if (materialId) query = query.eq("material_id", materialId);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as unknown as LearningQuiz[];
    },
  });
}

export function useLearningQuiz(quizId: string) {
  return useQuery({
    queryKey: ["learning-quiz", quizId],
    queryFn: async () => {
      const { data, error } = await quizSupabase.rpc("get_learning_quiz_rpc", { p_quiz_id: quizId });
      if (error) throw error;
      const result = data as {
        quiz: LearningQuiz;
        questions: LearningQuizQuestion[];
      } | null;
      if (!result) throw new Error("Kuis tidak ditemukan");
      return result;
    },
    enabled: Boolean(quizId),
  });
}

export function useLearningQuizAttempts(quizId?: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["learning-quiz-attempts", user?.id, quizId],
    queryFn: async () => {
      if (!user?.id) return [];
      let query = quizSupabase
        .from("learning_quiz_attempts")
        .select("id, quiz_id, score, passed, started_at, submitted_at, time_taken_seconds, answers")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (quizId) query = query.eq("quiz_id", quizId);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as unknown as LearningQuizAttempt[];
    },
    enabled: Boolean(user?.id),
  });
}

export function useSubmitLearningQuiz() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { quizId: string; answers: Array<{ question_id: string; answer: string }>; timeTakenSeconds: number }) => {
      const { data, error } = await quizSupabase.rpc("submit_learning_quiz_rpc", {
        p_quiz_id: input.quizId,
        p_answers: input.answers,
        p_time_taken_seconds: input.timeTakenSeconds,
      });
      if (error) throw error;
      return data as unknown as LearningQuizSubmitResult;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["learning-quiz-attempts"] });
      queryClient.invalidateQueries({ queryKey: ["learning-quiz", variables.quizId] });
    },
  });
}

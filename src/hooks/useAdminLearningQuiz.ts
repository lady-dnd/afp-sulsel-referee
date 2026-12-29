import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const quizSupabase = supabase as any;

export interface AdminLearningQuizInput {
  material_id: string | null;
  title: string;
  description: string;
  time_limit_minutes: number | null;
  passing_score: number;
  max_attempts: number | null;
  shuffle_questions: boolean;
  shuffle_answers: boolean;
  is_published: boolean;
}

export interface AdminLearningQuizQuestionInput {
  quiz_id: string;
  question_type: "multiple_choice" | "true_false" | "video_case";
  prompt: string;
  video_url: string;
  options: Array<{ id: string; text: string }> | string[];
  correct_answer: string;
  explanation: string;
  law_reference: string;
  sort_order: number;
}

export function useAdminLearningQuizzes() {
  return useQuery({
    queryKey: ["admin-learning-quizzes"],
    queryFn: async () => {
      const { data, error } = await quizSupabase
        .from("learning_quizzes")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
}

export function useAdminLearningQuizQuestions(quizId: string) {
  return useQuery({
    queryKey: ["admin-learning-quiz-questions", quizId],
    queryFn: async () => {
      const { data, error } = await quizSupabase
        .from("learning_quiz_questions")
        .select("*")
        .eq("quiz_id", quizId)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: Boolean(quizId),
  });
}

export function useCreateAdminLearningQuiz() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AdminLearningQuizInput) => {
      const { data, error } = await quizSupabase.from("learning_quizzes").insert(input).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-learning-quizzes"] }),
  });
}

export function useUpdateAdminLearningQuiz() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; is_published: boolean }) => {
      const { data, error } = await quizSupabase
        .from("learning_quizzes")
        .update({ is_published: input.is_published })
        .eq("id", input.id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-learning-quizzes"] }),
  });
}

export function useAddAdminLearningQuizQuestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AdminLearningQuizQuestionInput) => {
      const { data, error } = await quizSupabase.from("learning_quiz_questions").insert({
        ...input,
        video_url: input.video_url || null,
      }).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => queryClient.invalidateQueries({ queryKey: ["admin-learning-quiz-questions", variables.quiz_id] }),
  });
}

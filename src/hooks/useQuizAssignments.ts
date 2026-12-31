import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export function useQuizAssignments() {
  return useQuery({
    queryKey: ["quiz-assignments"],
    queryFn: async () => {
      const { data, error } = await db
        .from("quiz_assignments")
        .select("*,package:quiz_packages(id,code,title,sport,passing_score,duration_minutes)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
}

export function useCreateQuizAssignment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const { data, error } = await db.rpc("quiz_create_assignment_rpc", {
        p_package_id: input.packageId,
        p_code: input.code,
        p_title: input.title,
        p_instructions: input.instructions,
        p_start_at: input.startAt,
        p_deadline_at: input.deadlineAt,
        p_duration_minutes: input.durationMinutes,
        p_max_attempts: input.maxAttempts,
        p_passing_score: input.passingScore,
        p_scope: input.scope,
        p_referee_ids: input.refereeIds,
        p_afk_ids: input.afkIds,
        p_license_levels: input.licenseLevels,
        p_categories: input.categories,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-assignments"] }),
  });
}

export function useQuizAssignmentStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { assignmentId: string; status: string }) => {
      const { data, error } = await db.rpc("quiz_set_assignment_status_rpc", {
        p_assignment_id: input.assignmentId,
        p_status: input.status,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-assignments"] }),
  });
}

export function useMyQuizAssignments() {
  return useQuery({
    queryKey: ["my-quiz-assessments"],
    queryFn: async () => {
      const { data, error } = await db.rpc("quiz_get_assigned_assessments_rpc");
      if (error) throw error;
      return (data || []) as any[];
    },
  });
}

export function useQuizAssessment(assignmentId: string) {
  return useQuery({
    queryKey: ["quiz-assessment", assignmentId],
    queryFn: async () => {
      const { data, error } = await db.rpc("quiz_get_assessment_rpc", { p_assignment_id: assignmentId });
      if (error) throw error;
      return data as any;
    },
    retry: false,
    enabled: Boolean(assignmentId),
  });
}

export function useSaveQuizAnswer() {
  return useMutation({
    mutationFn: async (input: { attemptId: string; questionId: string; selectedKeys: string[]; textAnswer?: string }) => {
      const { data, error } = await db.rpc("quiz_save_answer_rpc", {
        p_attempt_id: input.attemptId,
        p_question_id: input.questionId,
        p_selected_keys: input.selectedKeys,
        p_text_answer: input.textAnswer || null,
      });
      if (error) throw error;
      return data;
    },
  });
}

export function useSubmitQuizAttempt() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (attemptId: string) => {
      const { data, error } = await db.rpc("quiz_submit_attempt_rpc", { p_attempt_id: attemptId });
      if (error) throw error;
      return data as any;
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["my-quiz-assessments"] });
      client.invalidateQueries({ queryKey: ["quiz-assessment"] });
    },
  });
}

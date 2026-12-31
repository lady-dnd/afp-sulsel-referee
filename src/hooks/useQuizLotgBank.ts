import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export interface LotgQuestionOption {
  id: string;
  option_key: string;
  option_text: string;
  is_correct: boolean;
  sort_order: number;
}

export interface LotgQuestion {
  id: string;
  code: string;
  title: string;
  description: string | null;
  sport: "football" | "futsal";
  lotg_law: string | null;
  rule_edition: string | null;
  category_id: string | null;
  question_category: string | null;
  question_type: "single_select" | "multiple_select" | "true_false" | "case_study" | "scenario_based" | "video_test";
  difficulty: "easy" | "medium" | "hard" | "expert";
  content: string;
  explanation: string | null;
  reference_material: string | null;
  publication_status: "draft" | "published" | "archived";
  is_subjective: boolean;
  video_asset_id: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface LotgQuestionFilters {
  search?: string;
  sport?: "football" | "futsal" | "";
  law?: string;
  category?: string;
  difficulty?: LotgQuestion["difficulty"] | "";
  questionType?: LotgQuestion["question_type"] | "";
  status?: LotgQuestion["publication_status"] | "";
}

export function useQuizLotgQuestions(filters: LotgQuestionFilters = {}) {
  return useQuery({
    queryKey: ["quiz-lotg-questions", filters],
    queryFn: async () => {
      let query = db.from("quiz_questions").select("*").order("updated_at", { ascending: false });
      if (filters.search?.trim()) {
        const term = filters.search.trim();
        query = query.or(`code.ilike.%${term}%,title.ilike.%${term}%,content.ilike.%${term}%`);
      }
      if (filters.sport) query = query.eq("sport", filters.sport);
      if (filters.law?.trim()) query = query.ilike("lotg_law", `%${filters.law.trim()}%`);
      if (filters.category?.trim()) query = query.eq("question_category", filters.category.trim());
      if (filters.difficulty) query = query.eq("difficulty", filters.difficulty);
      if (filters.questionType) query = query.eq("question_type", filters.questionType);
      if (filters.status) query = query.eq("publication_status", filters.status);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as LotgQuestion[];
    },
  });
}

export function useQuizQuestionOptions(questionId: string) {
  return useQuery({
    queryKey: ["quiz-question-options", questionId],
    queryFn: async () => {
      const { data, error } = await db
        .from("quiz_question_options")
        .select("*")
        .eq("question_id", questionId)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return (data || []) as LotgQuestionOption[];
    },
    enabled: Boolean(questionId),
  });
}

export function useCreateLotgQuestion() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const { data, error } = await db.rpc("quiz_create_question_rpc", {
        p_code: input.code,
        p_title: input.title,
        p_description: input.description,
        p_sport: input.sport,
        p_lotg_law: input.lotgLaw,
        p_rule_edition: input.ruleEdition,
        p_category_id: input.categoryId || null,
        p_question_category: input.questionCategory,
        p_question_type: input.questionType,
        p_difficulty: input.difficulty,
        p_content: input.content,
        p_explanation: input.explanation,
        p_reference_material: input.referenceMaterial,
        p_is_subjective: input.isSubjective,
        p_options: input.options,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["quiz-lotg-questions"] });
      client.invalidateQueries({ queryKey: ["quiz-published-questions"] });
    },
  });
}

export function useUpdateLotgQuestion() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const { data, error } = await db.rpc("quiz_update_question_rpc", {
        p_question_id: input.id,
        p_title: input.title,
        p_description: input.description,
        p_lotg_law: input.lotgLaw,
        p_rule_edition: input.ruleEdition,
        p_category_id: input.categoryId || null,
        p_question_category: input.questionCategory,
        p_difficulty: input.difficulty,
        p_content: input.content,
        p_explanation: input.explanation,
        p_reference_material: input.referenceMaterial,
        p_options: input.options,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-lotg-questions"] }),
  });
}

export function useLotgQuestionAction(action: "duplicate" | "publish" | "archive") {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (questionId: string) => {
      const rpcName = action === "duplicate"
        ? "quiz_duplicate_question_rpc"
        : action === "publish"
          ? "quiz_publish_question_rpc"
          : "quiz_archive_question_rpc";
      const { data, error } = await db.rpc(rpcName, { p_question_id: questionId });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-lotg-questions"] }),
  });
}

export function useBulkImportLotgQuestions() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (rows: Array<Record<string, unknown>>) => {
      const { data, error } = await db.rpc("quiz_bulk_import_questions_rpc", { p_rows: rows });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-lotg-questions"] }),
  });
}

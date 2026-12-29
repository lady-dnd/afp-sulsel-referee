import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export type VideoAsset = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  sport: "football" | "futsal";
  provider: "youtube" | "vimeo";
  external_id: string | null;
  embed_url: string;
  thumbnail_url: string | null;
  match_reference: string | null;
  lotg_reference: string | null;
  video_category: string | null;
  difficulty: "easy" | "medium" | "hard" | "expert";
  duration_seconds: number | null;
  start_seconds: number;
  end_seconds: number | null;
  seek_policy: "free" | "restricted" | "no_seek";
  publication_status: "draft" | "published" | "archived";
  created_at: string;
};

export function useQuizVideoAssets() {
  return useQuery({
    queryKey: ["quiz-video-assets"],
    queryFn: async () => {
      const { data, error } = await db
        .from("video_test_assets")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as VideoAsset[];
    },
  });
}

export function useCreateVideoAsset() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const { data, error } = await db.rpc("quiz_create_video_asset_rpc", {
        p_code: input.code,
        p_title: input.title,
        p_description: input.description,
        p_sport: input.sport,
        p_provider: input.provider,
        p_embed_url: input.embedUrl,
        p_external_id: input.externalId,
        p_thumbnail_url: input.thumbnailUrl,
        p_match_reference: input.matchReference,
        p_lotg_reference: input.lotgReference,
        p_video_category: input.videoCategory,
        p_difficulty: input.difficulty,
        p_duration_seconds: input.durationSeconds,
        p_start_seconds: input.startSeconds,
        p_end_seconds: input.endSeconds,
        p_seek_policy: input.seekPolicy,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-video-assets"] }),
  });
}

export function useUpdateVideoAsset() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const { data, error } = await db.rpc("quiz_update_video_asset_rpc", {
        p_asset_id: input.id,
        p_title: input.title,
        p_description: input.description,
        p_embed_url: input.embedUrl,
        p_external_id: input.externalId,
        p_thumbnail_url: input.thumbnailUrl,
        p_match_reference: input.matchReference,
        p_lotg_reference: input.lotgReference,
        p_video_category: input.videoCategory,
        p_difficulty: input.difficulty,
        p_duration_seconds: input.durationSeconds,
        p_start_seconds: input.startSeconds,
        p_end_seconds: input.endSeconds,
        p_seek_policy: input.seekPolicy,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-video-assets"] }),
  });
}

export function useVideoAssetAction(action: "publish" | "archive") {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (assetId: string) => {
      const rpcName = action === "publish" ? "quiz_publish_video_asset_rpc" : "quiz_archive_video_asset_rpc";
      const { data, error } = await db.rpc(rpcName, { p_asset_id: assetId });
      if (error) throw error;
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["quiz-video-assets"] }),
  });
}

export function useCreateVideoQuestion() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const { data, error } = await db.rpc("quiz_create_video_question_rpc", {
        p_code: input.code,
        p_title: input.title,
        p_description: input.description,
        p_sport: input.sport,
        p_lotg_law: input.lotgLaw,
        p_rule_edition: input.ruleEdition,
        p_category_id: null,
        p_question_category: input.questionCategory,
        p_difficulty: input.difficulty,
        p_content: input.content,
        p_explanation: input.explanation,
        p_reference_material: input.referenceMaterial,
        p_video_asset_id: input.assetId,
        p_options: input.options,
        p_is_subjective: input.isSubjective,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["quiz-lotg-questions"] });
      client.invalidateQueries({ queryKey: ["quiz-video-questions"] });
    },
  });
}

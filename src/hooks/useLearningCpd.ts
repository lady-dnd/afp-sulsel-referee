import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";


export interface LearningCourse {
  id: string;
  title: string;
  description: string | null;
  cpd_hours: number;
  cpd_points: number;
  is_published: boolean;
  sort_order: number;
}

export interface LearningCourseItem {
  id: string;
  course_id: string;
  item_type: "material" | "quiz";
  material_id: string | null;
  quiz_id: string | null;
  sort_order: number;
  is_required: boolean;
}

export interface LearningCourseCompletion {
  id: string;
  user_id: string;
  course_id: string;
  completed_at: string;
  cpd_entry_id: string | null;
}

export interface LearningCpdEntry {
  id: string;
  user_id: string;
  activity_type: "course" | "quiz" | "offline_workshop" | "offline_seminar" | "offline_clinic" | "other";
  title: string;
  description: string | null;
  cpd_hours: number;
  cpd_points: number;
  activity_date: string;
  source_course_id: string | null;
  source_quiz_id: string | null;
  recorded_by: string | null;
  evidence_url: string | null;
  created_at: string;
}

export function useLearningCourses() {
  return useQuery({
    queryKey: ["learning-courses"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("learning_courses")
        .select("id, title, description, cpd_hours, cpd_points, is_published, sort_order")
        .eq("is_published", true)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return (data || []) as LearningCourse[];
    },
  });
}

export function useLearningCourseItems(courseId: string) {
  return useQuery({
    queryKey: ["learning-course-items", courseId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("learning_course_items")
        .select("id, course_id, item_type, material_id, quiz_id, sort_order, is_required")
        .eq("course_id", courseId)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return (data || []) as LearningCourseItem[];
    },
    enabled: Boolean(courseId),
  });
}

export function useLearningCourseCompletions() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["learning-course-completions", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await supabase
        .from("learning_course_completions")
        .select("id, user_id, course_id, completed_at, cpd_entry_id")
        .eq("user_id", user.id)
        .order("completed_at", { ascending: false });
      if (error) throw error;
      return (data || []) as LearningCourseCompletion[];
    },
    enabled: Boolean(user?.id),
  });
}

export function useLearningCpdEntries() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["learning-cpd-entries", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await supabase
        .from("learning_cpd_entries")
        .select("id, user_id, activity_type, title, description, cpd_hours, cpd_points, activity_date, source_course_id, source_quiz_id, recorded_by, evidence_url, created_at")
        .eq("user_id", user.id)
        .order("activity_date", { ascending: false });
      if (error) throw error;
      return (data || []) as LearningCpdEntry[];
    },
    enabled: Boolean(user?.id),
  });
}

export function useCompleteLearningCourse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (courseId: string) => {
      const { data, error } = await supabase.rpc("complete_learning_course_rpc", { p_course_id: courseId });
      if (error) throw error;
      return data as { completed: boolean; remaining?: number; already_completed?: boolean; cpd_hours?: number; cpd_points?: number };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["learning-course-completions"] });
      queryClient.invalidateQueries({ queryKey: ["learning-cpd-entries"] });
    },
  });
}

export interface OfflineCpdInput {
  userId: string;
  activityType: "offline_workshop" | "offline_seminar" | "offline_clinic" | "other";
  title: string;
  description: string;
  cpdHours: number;
  cpdPoints: number;
  activityDate: string;
  evidenceUrl?: string;
}

export function useAdminLearningCourses() {
  return useQuery({
    queryKey: ["admin-learning-courses"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("learning_courses")
        .select("id, title, description, cpd_hours, cpd_points, is_published, sort_order")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return (data || []) as LearningCourse[];
    },
  });
}

export function useCreateLearningCourse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { title: string; description: string; cpdHours: number; cpdPoints: number; isPublished: boolean }) => {
      const { data, error } = await supabase.from("learning_courses").insert({
        title: input.title,
        description: input.description,
        cpd_hours: input.cpdHours,
        cpd_points: input.cpdPoints,
        is_published: input.isPublished,
        sort_order: 0,
      }).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-learning-courses"] });
      queryClient.invalidateQueries({ queryKey: ["learning-courses"] });
    },
  });
}

export function useAddLearningCourseItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { courseId: string; itemType: "material" | "quiz"; targetId: string; sortOrder: number }) => {
      const result = input.itemType === "material"
        ? await supabase.from("learning_course_items").insert({
            course_id: input.courseId,
            item_type: "material",
            material_id: input.targetId,
            sort_order: input.sortOrder,
            is_required: true,
          }).select().single()
        : await supabase.from("learning_course_items").insert({
            course_id: input.courseId,
            item_type: "quiz",
            quiz_id: input.targetId,
            sort_order: input.sortOrder,
            is_required: true,
          }).select().single();
      const { data, error } = result;
      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["learning-course-items", variables.courseId] });
    },
  });
}

export function useAddOfflineCpd() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: OfflineCpdInput) => {
      const { data, error } = await supabase.rpc("add_offline_cpd_rpc", {
        p_user_id: input.userId,
        p_activity_type: input.activityType,
        p_title: input.title,
        p_description: input.description,
        p_cpd_hours: input.cpdHours,
        p_cpd_points: input.cpdPoints,
        p_activity_date: input.activityDate,
        p_evidence_url: input.evidenceUrl || undefined,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["learning-cpd-entries"] });
      queryClient.invalidateQueries({ queryKey: ["admin-learning-cpd-entries"] });
    },
  });
}

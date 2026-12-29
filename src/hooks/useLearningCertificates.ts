import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { computeDocumentHash } from "@/lib/officialDocument";


export interface LearningCertificate {
  id: string;
  user_id: string;
  course_id: string;
  issued_document_id: string | null;
  certificate_number: string | null;
  verification_token: string | null;
  issued_at: string | null;
}

export interface LearningComplianceRow {
  id: string;
  full_name: string;
  afk_name: string | null;
  cpd_hours: number;
  cpd_points: number;
  completed_courses: number;
  certificates: number;
}

export interface LearningComplianceReport {
  year: number;
  total_referees: number;
  rows: LearningComplianceRow[];
}

export function useLearningCertificates() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["learning-certificates", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await supabase
        .from("learning_course_certificates")
        .select("id, user_id, course_id, issued_document_id, certificate_number, verification_token, issued_at")
        .eq("user_id", user.id)
        .order("issued_at", { ascending: false });
      if (error) throw error;
      return (data || []) as LearningCertificate[];
    },
    enabled: Boolean(user?.id),
  });
}

export function useIssueLearningCertificate() {
  const queryClient = useQueryClient();
  const { profile, user } = useAuth();
  return useMutation({
    mutationFn: async (input: { courseId: string; courseTitle: string; cpdHours: number; cpdPoints: number; completedAt: string }) => {
      const snapshot = {
        course_id: input.courseId,
        course_title: input.courseTitle,
        recipient_name: profile?.full_name || "Wasit AFP Sulsel",
        recipient_id: user?.id,
        cpd_hours: input.cpdHours,
        cpd_points: input.cpdPoints,
        completed_at: input.completedAt,
      };
      const contentHash = await computeDocumentHash(snapshot);
      const { data, error } = await supabase.rpc("issue_learning_course_certificate_rpc", {
        p_course_id: input.courseId,
        p_content_hash: contentHash,
      });
      if (error) throw error;
      return data as {
        certificate_id: string;
        document_number: string;
        verification_token: string;
        issued_at: string;
        already_issued: boolean;
      };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["learning-certificates"] });
    },
  });
}

export function useLearningCpdCompliance(kabupatenKotaId?: string) {
  return useQuery({
    queryKey: ["learning-cpd-compliance", kabupatenKotaId || null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("learning_cpd_compliance_rpc", {
        p_kabupaten_kota_id: kabupatenKotaId || undefined,
      });
      if (error) throw error;
      return data as unknown as LearningComplianceReport;
    },
  });
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface AffiliationRequestRow {
  id: string;
  subject_type: "player" | "coach";
  subject_user_id: string;
  organization_type: "club" | "school";
  club_id: string | null;
  school_id: string | null;
  initiated_by: "subject" | "organization";
  status: "pending" | "accepted" | "rejected" | "cancelled";
  note: string | null;
  created_by: string;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
  organization_name?: string | null;
}

const affiliationClient = supabase as unknown as {
  rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
};

export function useAffiliationRequests() {
  return useQuery({
    queryKey: ["affiliation-requests"],
    queryFn: async () => {
      const { data, error } = await affiliationClient.rpc("list_affiliation_requests_rpc");
      if (error) throw new Error(error.message);
      const requests = (Array.isArray(data) ? data : []) as AffiliationRequestRow[];
      const clubIds = [...new Set(requests.flatMap((request) => request.club_id ? [request.club_id] : []))];
      const schoolIds = [...new Set(requests.flatMap((request) => request.school_id ? [request.school_id] : []))];
      const [clubs, schools] = await Promise.all([
        clubIds.length
          ? supabase.from("clubs").select("id,name").in("id", clubIds)
          : Promise.resolve({ data: [], error: null }),
        schoolIds.length
          ? supabase.from("schools").select("id,name").in("id", schoolIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (clubs.error) throw new Error(clubs.error.message);
      if (schools.error) throw new Error(schools.error.message);

      const organizationNames = new Map([
        ...(clubs.data ?? []).map((organization) => [organization.id, organization.name] as const),
        ...(schools.data ?? []).map((organization) => [organization.id, organization.name] as const),
      ]);
      return requests.map((request) => ({
        ...request,
        organization_name: organizationNames.get(request.club_id ?? request.school_id ?? "") ?? null,
      }));
    },
  });
}

export function useCreateAffiliationRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      subjectType: "player" | "coach";
      organizationType: "club" | "school";
      organizationId: string;
      note?: string;
    }) => {
      const { data, error } = await affiliationClient.rpc("create_affiliation_request_rpc", {
        p_subject_type: input.subjectType,
        p_organization_type: input.organizationType,
        p_club_id: input.organizationType === "club" ? input.organizationId : null,
        p_school_id: input.organizationType === "school" ? input.organizationId : null,
        p_note: input.note ?? null,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["affiliation-requests"] });
    },
  });
}

export function useCreateAffiliationInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      subjectType: "player" | "coach";
      subjectUserId: string;
      organizationType: "club" | "school";
      organizationId: string;
      note?: string;
    }) => {
      const { data, error } = await affiliationClient.rpc("create_affiliation_invitation_rpc", {
        p_subject_type: input.subjectType,
        p_subject_user_id: input.subjectUserId,
        p_organization_type: input.organizationType,
        p_club_id: input.organizationType === "club" ? input.organizationId : null,
        p_school_id: input.organizationType === "school" ? input.organizationId : null,
        p_note: input.note ?? null,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["affiliation-requests"] });
    },
  });
}

export function useRespondAffiliationRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { requestId: string; decision: "accepted" | "rejected" | "cancelled" }) => {
      const { data, error } = await affiliationClient.rpc("respond_affiliation_request_rpc", {
        p_request_id: input.requestId,
        p_decision: input.decision,
      });
      if (error) throw new Error(error.message);
      return data as boolean;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["affiliation-requests"] });
    },
  });
}

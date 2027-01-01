import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { computeDocumentHash } from "@/lib/officialDocument";

export interface MatchSheetPublicSnapshot {
  event_name: string;
  match_number: number;
  stage_round: string | null;
  match_date: string;
  kickoff_time: string;
  venue_court: string | null;
  team_a: string;
  team_b: string;
  score_a: number;
  score_b: number;
  finalized_at: string;
  match_hash: string;
  officials: Array<{
    role: string;
    name: string | null;
    license_level: string | null;
  }>;
  approvals: Array<{
    role: string;
    name: string;
    license_level: string | null;
    approved_at: string;
    snapshot_hash: string;
  }>;
}

export interface MatchSheetPublicVerification {
  valid: boolean;
  status: "issued" | "revoked" | "not_found" | "integrity_failed";
  message: string;
  document?: {
    document_number: string;
    issued_at: string;
    status: string;
    content_hash?: string;
    snapshot?: MatchSheetPublicSnapshot;
  };
}

const matchSheetVerifyRpcClient = supabase as unknown as {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

export function useVerifyMatchSheetDocument(token: string, enabled: boolean) {
  return useQuery({
    queryKey: ["match-sheet-document-verify", token],
    queryFn: async () => {
      const { data, error } = await matchSheetVerifyRpcClient.rpc(
        "verify_match_sheet_document",
        { p_verification_token: token },
      );
      if (error) throw new Error(error.message);
      return data as MatchSheetPublicVerification;
    },
    enabled: Boolean(token) && enabled,
  });
}

export type OfficialDocumentIssueInput = {
  documentType: string;
  sourceEntityType: string;
  sourceEntityId: string;
  snapshot: Record<string, unknown>;
  issuedBy?: string | null;
};

export function useVerifyOfficialDocument(token: string) {
  return useQuery({
    queryKey: ["official-document-verify", token],
    queryFn: async () => {
      if (!token) return null;

      const { data, error } = await supabase.rpc("verify_official_document", {
        p_verification_token: token,
      });

      if (error) throw error;
      return data as {
        valid: boolean;
        status: string;
        message: string;
        document?: {
          id: string;
          document_number: string;
          document_type: string;
          source_entity_id: string;
          issued_at: string;
          status: string;
          content_hash: string;
          snapshot: Record<string, unknown>;
        };
      } | null;
    },
    enabled: !!token,
  });
}

export function useIssueOfficialDocument() {
  return useMutation({
    mutationFn: async (input: OfficialDocumentIssueInput) => {
      const contentHash = await computeDocumentHash({
        document_type: input.documentType,
        source_entity_type: input.sourceEntityType,
        source_entity_id: input.sourceEntityId,
        snapshot: input.snapshot,
      });

      const { data, error } = await supabase.rpc("issue_official_document", {
        p_document_type: input.documentType,
        p_source_entity_type: input.sourceEntityType,
        p_source_entity_id: input.sourceEntityId,
        p_snapshot: input.snapshot as never,
        p_content_hash: contentHash,
        p_issued_by: input.issuedBy ?? undefined,
      });

      if (error) throw error;
      return data;
    },
  });
}

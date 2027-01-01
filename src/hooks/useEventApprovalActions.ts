import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { computeDocumentHash } from "@/lib/officialDocument";
import { buildRecommendationPdfPayload, downloadEventRecommendationPdf } from "@/lib/pdf/eventRecommendationPdf";
import { toast } from "sonner";
import { invokeServerTask } from "@/lib/server-tasks";
import { filterEligibleOfficialsForAssignmentLetter, buildRefereeAssignmentLetterPayload, downloadRefereeAssignmentLetterPdf } from "@/lib/pdf/refereeAssignmentLetterPdf";
import { filterEligibleRefereesForAttachment } from "@/lib/eventRecommendation";

export interface IssuedDocument {
  id: string;
  document_number: string;
  verification_token: string;
  document_type: string;
  source_entity_type: string;
  source_entity_id: string;
  snapshot: Record<string, unknown>;
  content_hash: string;
  status: string;
  issued_at: string;
}

type ReissuedDocumentRecord = {
  id: string;
  document_number: string;
  verification_token: string;
  status?: string;
  snapshot?: Record<string, unknown>;
  content_hash?: string;
  issued_at?: string;
};

const approvalRpcClient = supabase as unknown as {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};

// Keep approval-only hooks in a leaf module so lazy /approvals route loads
// do not depend on exports tree-shaken out of earlier useEvents bundles.
export function useEventRecommendationDocument(eventId: string) {
  return useQuery({
    queryKey: ["event-recommendation-document", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("issued_documents")
        .select("*")
        .eq("source_entity_type", "events")
        .eq("source_entity_id", eventId)
        .eq("document_type", "event_recommendation")
        .maybeSingle();

      if (error) throw error;
      return data as IssuedDocument | null;
    },
    enabled: Boolean(eventId),
  });
}

export function useRefereeAssignmentLetterDocument(eventId: string) {
  return useQuery({
    queryKey: ["referee-assignment-letter-document", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("issued_documents")
        .select("*")
        .eq("source_entity_type", "events")
        .eq("source_entity_id", eventId)
        .eq("document_type", "referee_assignment_letter")
        .maybeSingle();
      if (error) throw error;
      return data as IssuedDocument | null;
    },
    enabled: Boolean(eventId),
  });
}

export function useIssueRefereeAssignmentLetter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ eventId }: { eventId: string }) => {
      const { data: eventData, error: eventError } = await supabase
        .from("events")
        .select("name, start_date, end_date, location, kabupaten_kota:kabupaten_kota_id(name)")
        .eq("id", eventId)
        .single();
      if (eventError || !eventData) throw eventError ?? new Error("Event tidak ditemukan");
      const { data: assignments, error: assignmentsError } = await supabase
        .from("event_assignments")
        .select("role, status, deleted_at, referee:referee_id(full_name, kabupaten_kota:kabupaten_kota_id(name))")
        .eq("event_id", eventId)
        .in("status", ["confirmed", "pending"])
        .is("deleted_at", null);
      if (assignmentsError) throw assignmentsError;
      const officials = filterEligibleOfficialsForAssignmentLetter(assignments ?? []);
      const snapshot = {
        name: eventData.name,
        start_date: eventData.start_date,
        end_date: eventData.end_date,
        location: eventData.location,
        kabupaten_kota: (eventData.kabupaten_kota as { name?: string } | null)?.name ?? null,
        assigned_officials: officials.map((official) => ({
          name: official.name,
          role: official.role,
          kabupaten_kota: official.asal,
          status: official.status,
        })),
      };
      const contentHash = await computeDocumentHash(snapshot);
      const { data, error } = await approvalRpcClient.rpc("issue_referee_assignment_letter_rpc", {
        p_event_id: eventId,
        p_content_hash: contentHash,
        p_snapshot: snapshot,
      });
      if (error) throw new Error(error.message);
      const result = data as { document_number?: string; verification_token?: string; snapshot?: Record<string, unknown> };
      if (!result.document_number || !result.verification_token) throw new Error("Surat Tugas gagal diterbitkan");
      return result;
    },
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["referee-assignment-letter-document"] }),
        queryClient.invalidateQueries({ queryKey: ["official-document-verify"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["event-assignments", variables.eventId] }),
      ]);
      toast.success("Surat Tugas Wasit berhasil diterbitkan atau diperbarui.");
    },
  });
}

export function useReissueEventRecommendation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, userId }: { eventId: string; userId: string }) => {
      const { data: eventData, error: eventError } = await supabase
        .from("events")
        .select("*, kabupaten_kota:kabupaten_kota!events_kabupaten_kota_id_fkey(name)")
        .eq("id", eventId)
        .single();

      if (eventError || !eventData) throw eventError ?? new Error("Event tidak ditemukan");
      const event = eventData as typeof eventData & {
        applicant_name?: string | null;
        applicant_organization?: string | null;
        kabupaten_kota?: { name?: string | null } | null;
      };
      if (event.status !== "DISETUJUI" && event.status !== "SELESAI") {
        throw new Error("Surat rekomendasi hanya dapat diterbitkan untuk event yang disetujui.");
      }

      const { data: applicantContact, error: contactError } = await supabase
        .from("event_applicant_contacts" as never)
        .select("applicant_phone, applicant_email")
        .eq("event_id", eventId)
        .maybeSingle();
      if (contactError) throw contactError;

      const contact = applicantContact as {
        applicant_phone?: string | null;
        applicant_email?: string | null;
      } | null;
      const { data: approverProfile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", userId)
        .maybeSingle();
      const [{ data: existingPreview }, { data: activeAssignments }] = await Promise.all([
        supabase
          .from("issued_documents")
          .select("snapshot")
          .eq("source_entity_type", "events")
          .eq("source_entity_id", eventId)
          .eq("document_type", "event_recommendation")
          .maybeSingle(),
        supabase
          .from("event_assignments")
          .select("role, status, deleted_at, referee:referee_id(full_name, license_level, kabupaten_kota:kabupaten_kota_id(name))")
          .eq("event_id", eventId)
          .in("status", ["confirmed", "pending"])
          .is("deleted_at", null),
      ]);
      const existingSnapshot = (existingPreview as ReissuedDocumentRecord | null)?.snapshot;
      const eligibleReferees = filterEligibleRefereesForAttachment(activeAssignments ?? []);
      const snapshotAssignedReferees = eligibleReferees.length > 0
        ? eligibleReferees
        : Array.isArray(existingSnapshot?.assigned_referees)
          ? existingSnapshot.assigned_referees
          : [];

      const snapshot = {
        event_id: eventId,
        name: event.name,
        start_date: event.start_date,
        end_date: event.end_date,
        location: event.location,
        category: event.category,
        kabupaten_kota: event.kabupaten_kota?.name ?? null,
        applicant_name: event.applicant_name ?? null,
        applicant_organization: event.applicant_organization ?? null,
        applicant_phone: contact?.applicant_phone ?? null,
        applicant_email: contact?.applicant_email ?? null,
        request_letter_number: (eventData as typeof eventData & { request_letter_number?: string | null }).request_letter_number ?? null,
        assigned_referees: snapshotAssignedReferees,
        approved_at: new Date().toISOString(),
        approved_by: approverProfile?.full_name || "Admin AFP Sulsel",
      };
      const contentHash = await computeDocumentHash(snapshot);

      const { data: existingDocument, error: existingDocumentError } = await supabase
        .from("issued_documents")
        .select("id, document_number, verification_token, status, snapshot, content_hash, issued_at")
        .eq("source_entity_type", "events")
        .eq("source_entity_id", eventId)
        .eq("document_type", "event_recommendation")
        .maybeSingle();
      if (existingDocumentError) throw existingDocumentError;

      const existing = existingDocument as ReissuedDocumentRecord | null;
      if (!existing) {
        throw new Error("Surat rekomendasi event belum pernah diterbitkan.");
      }
      if (existing.status === "revoked") {
        throw new Error("Dokumen rekomendasi sebelumnya telah dicabut dan perlu ditinjau Admin Provinsi.");
      }

      const { error: reissueError } = await approvalRpcClient.rpc("reissue_event_recommendation_rpc", {
        p_event_id: eventId,
        p_new_document_hash: contentHash,
        p_new_metadata: snapshot,
      });
      if (reissueError) throw new Error(reissueError.message);

      const document: ReissuedDocumentRecord = {
        ...existing,
        snapshot,
        content_hash: contentHash,
        issued_at: new Date().toISOString(),
      };

      const { error: updateError } = await supabase
        .from("events")
        .update({
          recommendation_token: document.verification_token,
          recommendation_number: document.document_number,
        } as never)
        .eq("id", eventId);
      if (updateError) throw updateError;

      if (!document.content_hash || !document.issued_at) {
        throw new Error("Metadata surat rekomendasi belum lengkap untuk membuat PDF.");
      }
      const verificationUrl = new URL(
        `/verify/${encodeURIComponent(document.verification_token)}`,
        window.location.origin,
      ).toString();
      const payload = buildRecommendationPdfPayload(
        {
          document_number: document.document_number,
          issued_at: document.issued_at,
          content_hash: document.content_hash,
          snapshot: document.snapshot,
        },
        document.verification_token,
        verificationUrl,
      );
      await downloadEventRecommendationPdf(
        payload,
        `${document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`,
      );
      return document;
    },
    onSuccess: async () => {
      toast.success("Surat rekomendasi berhasil diterbitkan ulang.");
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["event-recommendation-document"] }),
        queryClient.invalidateQueries({ queryKey: ["official-document-verify"] }),
      ]);
    },
    onError: (error) => {
      toast.error("Gagal menerbitkan ulang surat rekomendasi: " + error.message);
    },
  });
}

export interface FinalizeRefereeAssignmentInput {
  eventId: string;
  resendMode?: "new_or_failed" | "all";
  referees: Array<{
    id: string;
    referee_id: string;
    status: "pending" | "confirmed" | "declined" | "cancelled";
    role: string;
    referee?: {
      full_name?: string | null;
      license_level?: string | null;
      kabupaten_kota?: { name?: string | null } | null;
    } | null;
  }>;
}

export function useFinalizeEventRefereeAssignment() {
  return useFinalizeEventRefereeAssignments();
}

export function useFinalizeEventRefereeAssignments() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, resendMode = "new_or_failed" }: FinalizeRefereeAssignmentInput) => {
      const { data: finalizationResult, error: finalizationError } = await invokeServerTask("finalize-event-referee-assignment", {
        body: { eventId, resendMode },
      });
      if (finalizationError) throw new Error(finalizationError.message);
      return finalizationResult;
    },
    onSuccess: async (finalizationResult, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["event-recommendation-document"] }),
        queryClient.invalidateQueries({ queryKey: ["official-document-verify"] }),
        queryClient.invalidateQueries({ queryKey: ["referee-assignment-letter-document"] }),
        queryClient.invalidateQueries({ queryKey: ["referee-events"] }),
        queryClient.invalidateQueries({ queryKey: ["event-assignments"] }),
        queryClient.invalidateQueries({ queryKey: ["event-assignments", variables.eventId] }),
        queryClient.invalidateQueries({ queryKey: ["organizer-events"] }),
        queryClient.invalidateQueries({ queryKey: ["event-whatsapp-status", variables.eventId] }),
      ]);
      const whatsappSent = typeof finalizationResult?.whatsappSent === "number" ? finalizationResult.whatsappSent : 0;
      const whatsappFailed = typeof finalizationResult?.whatsappFailed === "number" ? finalizationResult.whatsappFailed : 0;
      const whatsappSkipped = typeof finalizationResult?.whatsappSkipped === "number" ? finalizationResult.whatsappSkipped : 0;
      const whatsappAlreadySent = typeof finalizationResult?.whatsappAlreadySent === "number" ? finalizationResult.whatsappAlreadySent : 0;
      const alreadySentDetail = whatsappAlreadySent > 0 ? `; ${whatsappAlreadySent} sudah pernah terkirim` : "";
      toast.success(`Penugasan selesai: ${whatsappSent} terkirim, ${whatsappFailed} gagal, ${whatsappSkipped} dilewati${alreadySentDetail}.`);
    },
    onError: (error) => {
      toast.error("Gagal menyelesaikan penugasan: " + error.message);
    },
  });
}

export function useAddRegionalAdvisoryNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, note }: { eventId: string; note: string }) => {
      const { error } = await approvalRpcClient.rpc("add_regional_advisory_note_rpc", {
        p_event_id: eventId,
        p_note: note,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["event-approvals", variables.eventId] }),
        queryClient.invalidateQueries({ queryKey: ["event-approvals"] }),
      ]);
      toast.success("Catatan masukan wilayah berhasil disimpan.");
    },
    onError: (error) => {
      toast.error("Gagal menyimpan catatan masukan wilayah: " + error.message);
    },
  });
}
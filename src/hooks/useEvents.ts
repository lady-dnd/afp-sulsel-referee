import { invokeServerTask } from "@/lib/server-tasks";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { computeDocumentHash } from "@/lib/officialDocument";
import { toast } from "sonner";
import { createNotification } from "./useNotifications";
import { format } from "date-fns";
import { logEventAccessChange, writeAuditLog } from "@/lib/authAudit";
import { mapBookingErrorMessage, type BookedDateRange } from "@/lib/eventBooking";
import { getEventNotificationRecipientIds } from "@/lib/eventNotification";
export { useEventApplicantContact, type EventApplicantContact } from "./useEventApplicantContact";
export {
  useEventRecommendationDocument,
  useReissueEventRecommendation,
  useFinalizeEventRefereeAssignment,
  useAddRegionalAdvisoryNote,
  type IssuedDocument,
} from "./useEventApprovalActions";

export type EventStatus = "DIAJUKAN" | "DISETUJUI" | "DITOLAK" | "SELESAI";

export interface Event {
  id: string;
  name: string;
  date: string;
  start_date: string | null;
  end_date: string | null;
  location: string | null;
  category: string | null;
  status: EventStatus;
  description: string | null;
  created_by: string | null;
  organizer_user_id?: string | null;
  kabupaten_kota_id: string | null;
  tournament_scope?: "LOKAL_KABUPATEN" | "LINTAS_WILAYAH" | "PROVINSI" | "NASIONAL_OPEN";
  allowed_regency_ids?: string[] | null;
  applicant_name?: string | null;
  applicant_organization?: string | null;
  request_letter_number?: string | null;
  referee_assignment_letter_number?: string | null;
  referee_assignment_letter_token?: string | null;
  recommendation_token?: string | null;
  recommendation_number?: string | null;
  recommendation_status?: "pending_approval" | "waiting_referee_assignment" | "issued" | null;
  referee_assignment_finalized_at?: string | null;
  flyer_path?: string | null;
  public_description?: string | null;
  yellow_card_fine?: number;
  red_card_fine?: number;
  document_path?: string | null;
  created_at: string;
  updated_at: string;
  // Joined data
  creator?: {
    id: string;
    full_name: string;
  } | null;
  organizer?: {
    id: string;
    full_name: string;
  } | null;
  kabupaten_kota?: {
    id: string;
    name: string;
  } | null;
}

export interface EventOrganizerSearchResult {
  id: string;
  full_name: string;
  email: string | null;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
}

interface EventOrganizerSearchClient {
  rpc(name: string, args?: Record<string, unknown>): Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
}

const eventOrganizerSearchClient = supabase as unknown as EventOrganizerSearchClient;

interface EventMutationRpcClient {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}

const eventMutationRpcClient = supabase as unknown as EventMutationRpcClient;

interface EventBookingRpcClient {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
}

const eventBookingRpcClient = supabase as unknown as EventBookingRpcClient;

export interface EventApproval {
  id: string;
  event_id: string;
  status: string;
  notes: string | null;
  approver_id: string | null;
  created_at: string;
  updated_at: string;
  // Joined data
  approver?: {
    id: string;
    full_name: string;
  } | null;
}

export function useEvents(filters?: { status?: EventStatus; kabupatenKotaId?: string | null; includeDeleted?: boolean }) {
  return useQuery({
    queryKey: ["events", filters],
    queryFn: async () => {
      let query = supabase
        .from("events")
        .select(`
          *,
          creator:profiles!events_created_by_fkey (id, full_name),
          organizer:profiles!events_organizer_user_id_fkey (id, full_name),
          kabupaten_kota:kabupaten_kota!events_kabupaten_kota_id_fkey (id, name)
        `)
        .order("start_date", { ascending: false });

      // Filter deleted events unless explicitly requested
      if (!filters?.includeDeleted) {
        query = query.is("deleted_at", null);
      }

      if (filters?.status) {
        query = query.eq("status", filters.status);
      }
      if (filters?.kabupatenKotaId) {
        query = query.eq("kabupaten_kota_id", filters.kabupatenKotaId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as Event[];
    },
  });
}

export interface PagedEventsFilters {
  page: number;
  pageSize: number;
  status?: EventStatus;
  statuses?: EventStatus[];
  kabupatenKotaId?: string | null;
  category?: string | null;
  search?: string;
  organizerUserId?: string | null;
  sort?: "submission_oldest" | "submission_newest" | "event_date_newest";
}

export interface PagedEventsResult {
  events: Event[];
  totalCount: number;
}

export function usePagedEvents(filters: PagedEventsFilters) {
  const page = Math.max(1, filters.page);
  const pageSize = Math.max(1, filters.pageSize);
  const safeSearch = filters.search?.trim().replace(/[^\p{L}\p{N}@._ -]/gu, " ").replace(/\s+/g, " ");

  return useQuery({
    queryKey: ["events-page", { ...filters, page, pageSize, search: safeSearch }],
    queryFn: async (): Promise<PagedEventsResult> => {
      let query = supabase
        .from("events")
        .select(`
          *,
          creator:profiles!events_created_by_fkey (id, full_name),
          organizer:profiles!events_organizer_user_id_fkey (id, full_name),
          kabupaten_kota:kabupaten_kota!events_kabupaten_kota_id_fkey (id, name)
        `, { count: "exact" })
        .is("deleted_at", null);

      if (filters.status) query = query.eq("status", filters.status);
      if (filters.statuses?.length) query = query.in("status", filters.statuses);
      if (filters.kabupatenKotaId) query = query.eq("kabupaten_kota_id", filters.kabupatenKotaId);
      if (filters.category) query = query.eq("category", filters.category);
      if (filters.organizerUserId) {
        query = query.or(`organizer_user_id.eq.${filters.organizerUserId},created_by.eq.${filters.organizerUserId}`);
      }
      if (safeSearch) {
        const pattern = `%${safeSearch}%`;
        query = query.or(`name.ilike.${pattern},applicant_name.ilike.${pattern},applicant_organization.ilike.${pattern}`);
      }

      if (filters.sort === "submission_oldest") {
        query = query.order("created_at", { ascending: true });
      } else if (filters.sort === "event_date_newest") {
        query = query.order("start_date", { ascending: false }).order("created_at", { ascending: false });
      } else {
        query = query.order("created_at", { ascending: false });
      }

      const from = (page - 1) * pageSize;
      const { data, count, error } = await query.range(from, from + pageSize - 1);
      if (error) throw error;

      return {
        events: (data ?? []) as Event[],
        totalCount: count ?? 0,
      };
    },
  });
}

export function useSearchEventOrganizers(search: string, enabled: boolean) {
  const searchTerm = search.trim();
  return useQuery({
    queryKey: ["event-organizers", searchTerm],
    queryFn: async (): Promise<EventOrganizerSearchResult[]> => {
      const { data, error } = await eventOrganizerSearchClient.rpc("search_event_organizers", {
        p_search: searchTerm || null,
      });
      if (error) throw new Error(error.message);
      return (data ?? []) as EventOrganizerSearchResult[];
    },
    enabled,
    staleTime: 30_000,
  });
}

// Hook to get pending events count for approval badge
export function usePendingEventsCount(kabupatenKotaId?: string) {
  return useQuery({
    queryKey: ["pending-events-count", kabupatenKotaId],
    queryFn: async () => {
      let query = supabase
        .from("events")
        .select("id", { count: "exact", head: true })
        .eq("status", "DIAJUKAN")
        .is("deleted_at", null);

      if (kabupatenKotaId) {
        query = query.eq("kabupaten_kota_id", kabupatenKotaId);
      }

      const { count, error } = await query;
      if (error) throw error;
      return count || 0;
    },
  });
}

export function useEvent(id: string) {
  return useQuery({
    queryKey: ["events", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select(`
          *,
          creator:profiles!events_created_by_fkey (id, full_name),
          organizer:profiles!events_organizer_user_id_fkey (id, full_name),
          kabupaten_kota:kabupaten_kota!events_kabupaten_kota_id_fkey (id, name)
        `)
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle();

      if (error) throw error;
      return data as Event | null;
    },
    enabled: !!id,
  });
}

// Hook to count active assignments for an event (for delete validation)
export function useActiveAssignmentsCount(eventId: string) {
  return useQuery({
    queryKey: ["event-assignments-count", eventId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("event_assignments")
        .select("id", { count: "exact", head: true })
        .eq("event_id", eventId)
        .not("status", "in", "(cancelled,declined)");

      if (error) throw error;
      return count || 0;
    },
    enabled: !!eventId,
  });
}

export function useEventApprovals(eventId: string) {
  return useQuery({
    queryKey: ["event-approvals", eventId],
    queryFn: async () => {
      // Optimized: Use join to get approver profile in single query
      const { data, error } = await supabase
        .from("event_approvals")
        .select(`
          *,
          profiles!approver_id (
            id,
            full_name
          )
        `)
        .eq("event_id", eventId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      
      // Map the joined profiles to approver field
      return (data || []).map(approval => ({
        ...approval,
        approver: (approval as typeof approval & {
          profiles?: EventApproval["approver"];
        }).profiles || null,
      })) as EventApproval[];
    },
    enabled: !!eventId,
  });
}

export function useKabupatenBookedDates(
  kabupatenKotaId?: string | null,
  excludeEventId?: string | null,
) {
  return useQuery({
    queryKey: ["kabupaten-booked-dates", kabupatenKotaId ?? null, excludeEventId ?? null],
    queryFn: async () => {
      if (!kabupatenKotaId) return [] as BookedDateRange[];
      const { data, error } = await eventBookingRpcClient.rpc("get_booked_event_dates_by_category", {
        p_kabupaten_kota_id: kabupatenKotaId,
        ...(excludeEventId ? { p_exclude_event_id: excludeEventId } : {}),
      });
      if (error) throw error;
      return (data || []) as BookedDateRange[];
    },
    enabled: Boolean(kabupatenKotaId),
  });
}

type EventRecommendationDocument = {
  id?: string;
  document_number: string;
  verification_token: string;
  status?: string;
  snapshot?: Record<string, unknown>;
  content_hash?: string;
  issued_at?: string;
};

async function issueEventRecommendation(
  eventId: string,
  userId: string,
  allowPending = false,
  reissue = false,
): Promise<EventRecommendationDocument> {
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
  if (!allowPending && event.status !== "DISETUJUI" && event.status !== "SELESAI") {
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
    request_letter_number: (event as typeof event & { request_letter_number?: string | null }).request_letter_number ?? null,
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

  let issuedDocument = existingDocument as EventRecommendationDocument | null;
  if (reissue && !issuedDocument) {
    throw new Error("Surat rekomendasi event belum pernah diterbitkan.");
  }
  if (reissue && issuedDocument) {
    const { error } = await eventMutationRpcClient.rpc("reissue_event_recommendation_rpc", {
      p_event_id: eventId,
      p_new_document_hash: contentHash,
      p_new_metadata: snapshot,
    });
    if (error) throw new Error(error.message);
    issuedDocument = {
      ...issuedDocument,
      snapshot,
      content_hash: contentHash,
      issued_at: new Date().toISOString(),
    };
  }
  if (!issuedDocument) {
    const { data, error } = await supabase.rpc("issue_official_document", {
      p_document_type: "event_recommendation",
      p_source_entity_type: "events",
      p_source_entity_id: eventId,
      p_snapshot: snapshot,
      p_content_hash: contentHash,
      p_issued_by: userId,
    });
    if (error?.code === "23505") {
      const { data: concurrentDocument, error: concurrentDocumentError } = await supabase
        .from("issued_documents")
        .select("id, document_number, verification_token, status, snapshot, content_hash, issued_at")
        .eq("source_entity_type", "events")
        .eq("source_entity_id", eventId)
        .eq("document_type", "event_recommendation")
        .maybeSingle();
      if (concurrentDocumentError) throw concurrentDocumentError;
      issuedDocument = concurrentDocument as EventRecommendationDocument | null;
    } else {
      if (error) throw error;
      issuedDocument = data as unknown as EventRecommendationDocument;
    }
  }
  if (!issuedDocument) throw new Error("Dokumen rekomendasi gagal diterbitkan");
  if (issuedDocument.status === "revoked") {
    throw new Error("Dokumen rekomendasi sebelumnya telah dicabut dan perlu ditinjau Admin Provinsi.");
  }

  const { error: updateError } = await supabase
    .from("events")
    .update({
      recommendation_token: issuedDocument.verification_token,
      recommendation_number: issuedDocument.document_number,
    } as never)
    .eq("id", eventId);
  if (updateError) throw updateError;

  return issuedDocument;
}

export function useIssueEventRecommendation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ eventId, userId }: { eventId: string; userId: string }) =>
      issueEventRecommendation(eventId, userId),
    onSuccess: async (_, variables) => {
      try {
        const { error } = await invokeServerTask("send-event-notification", {
          body: { eventId: variables.eventId, type: "approval", notificationStage: "issued" },
        });
        if (error) console.error("Recovered recommendation notification failed:", error);
      } catch (error) {
        console.error("Recovered recommendation notification failed:", error);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["event-approvals"] }),
        queryClient.invalidateQueries({ queryKey: ["official-document-verify"] }),
      ]);
      toast.success("Surat rekomendasi berhasil diterbitkan.");
    },
    onError: (error) => {
      toast.error("Gagal menerbitkan surat rekomendasi: " + error.message);
    },
  });
}

export function useCreateEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (event: {
      name: string;
      start_date: string;
      end_date: string;
      location?: string;
      category?: string;
      description?: string;
      kabupaten_kota_id?: string;
      created_by?: string;
      organizer_user_id?: string | null;
      status?: "DIAJUKAN" | "DISETUJUI";
      applicant_name?: string | null;
      applicant_phone?: string | null;
      applicant_email?: string | null;
      applicant_organization?: string | null;
      request_letter_number?: string | null;
      tournament_scope?: "LOKAL_KABUPATEN" | "LINTAS_WILAYAH" | "PROVINSI";
      allowed_regency_ids?: string[] | null;
      document_path?: string | null;
    }) => {
      const rpcResult = await supabase.rpc("submit_event_with_details_rpc", {
        p_name: event.name,
        p_start_date: event.start_date,
        p_end_date: event.end_date,
        p_tournament_scope: event.tournament_scope ?? "LOKAL_KABUPATEN",
        ...(event.location ? { p_location: event.location } : {}),
        ...(event.category ? { p_category: event.category } : {}),
        ...(event.description ? { p_description: event.description } : {}),
        ...(event.kabupaten_kota_id ? { p_kabupaten_kota_id: event.kabupaten_kota_id } : {}),
        ...(event.allowed_regency_ids ? { p_allowed_regency_ids: event.allowed_regency_ids } : {}),
        ...(event.organizer_user_id ? { p_organizer_user_id: event.organizer_user_id } : {}),
        ...(event.document_path ? { p_document_path: event.document_path } : {}),
        ...(event.applicant_name ? { p_applicant_name: event.applicant_name } : {}),
        ...(event.applicant_organization ? { p_applicant_organization: event.applicant_organization } : {}),
        ...(event.applicant_phone ? { p_applicant_phone: event.applicant_phone } : {}),
        ...(event.applicant_email ? { p_applicant_email: event.applicant_email } : {}),
        ...(event.request_letter_number ? { p_request_letter_number: event.request_letter_number } : {}),
      });

      if (!rpcResult.error) {
        return rpcResult.data as unknown as Event;
      }

      if (!/Could not find the function|PGRST202|submit_event_with_details_rpc/i.test(rpcResult.error.message)) {
        throw rpcResult.error;
      }

      const initialStatus = event.status ?? "DIAJUKAN";
      const { data: eventData, error: eventError } = await supabase
        .from("events")
        .insert({
          name: event.name,
          date: event.start_date, // Use start_date as the main date
          start_date: event.start_date,
          end_date: event.end_date,
          location: event.location,
          category: event.category,
          description: event.description,
          kabupaten_kota_id: event.kabupaten_kota_id,
          tournament_scope: event.tournament_scope ?? "LOKAL_KABUPATEN",
          allowed_regency_ids: event.allowed_regency_ids ?? null,
          created_by: event.created_by,
          organizer_user_id: event.organizer_user_id ?? null,
          document_path: event.document_path ?? null,
          status: initialStatus,
          applicant_name: event.applicant_name,
          applicant_organization: event.applicant_organization,
          request_letter_number: event.request_letter_number,
        } as never)
        .select()
        .single();

      if (eventError) throw eventError;

      if (event.applicant_phone || event.applicant_email) {
        const { error: contactError } = await supabase
          .from("event_applicant_contacts" as never)
          .upsert({
            event_id: eventData.id,
            applicant_phone: event.applicant_phone || null,
            applicant_email: event.applicant_email || null,
          } as never, { onConflict: "event_id" } as never);

        if (contactError) throw contactError;
      }

      // Create initial approval record
      const { error: approvalError } = await supabase
        .from("event_approvals")
        .insert({
          event_id: eventData.id,
          status: initialStatus === "DISETUJUI" ? "approved" : "pending",
          approver_id: event.created_by,
          notes: initialStatus === "DISETUJUI" ? "Event dibuat dan langsung disetujui oleh Admin Provinsi" : "Event diajukan",
        });

      if (approvalError) {
        console.error("Failed to create approval record:", approvalError);
      }

      if (event.organizer_user_id) {
        const actorId = event.created_by ?? (await supabase.auth.getUser()).data.user?.id ?? "";
        if (actorId) {
          const { data: organizerProfile } = await supabase
            .from("profiles")
            .select("full_name")
            .eq("id", event.organizer_user_id)
            .maybeSingle();
          await logEventAccessChange({
            eventId: eventData.id,
            actorId,
            oldOrganizerId: null,
            oldOrganizerName: null,
            newOrganizerId: event.organizer_user_id,
            newOrganizerName: organizerProfile?.full_name ?? null,
            reason: "Delegasi awal panitia penyelenggara event",
          });
        }
      }

      if (initialStatus === "DISETUJUI" && event.created_by) {
        try {
          await issueEventRecommendation(eventData.id, event.created_by);
        } catch (issueError) {
          console.error("Direct-approval recommendation issuance failed:", issueError);
        }

        try {
          const { error: approvalNotificationError } = await invokeServerTask("send-event-notification", {
            body: { eventId: eventData.id, type: "approval", notificationStage: "issued" },
          });
          if (approvalNotificationError) console.error("Direct-approval notification failed:", approvalNotificationError);
        } catch (error) {
          console.error("Direct-approval notification failed:", error);
        }
      }

      return eventData;
    },
    onSuccess: async (eventData, input) => {
      if (input.organizer_user_id && input.organizer_user_id !== input.created_by) {
        await createNotification({
          userId: input.organizer_user_id,
          type: "event",
          action: "organizer_assigned",
          title: "Anda menjadi penyelenggara event",
          message: `Anda ditautkan sebagai penyelenggara untuk event "${eventData.name}".`,
          entityType: "events",
          entityId: eventData.id,
        }).catch((error: unknown) => {
          console.error("Event organizer notification failed:", error);
        });
      }
      toast.success(eventData.status === "DISETUJUI" ? "Event berhasil dibuat dan disetujui" : "Event berhasil diajukan");
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-events"] }),
        queryClient.invalidateQueries({ queryKey: ["pending-events-count"] }),
        queryClient.invalidateQueries({ queryKey: ["organizer-events"] }),
        queryClient.invalidateQueries({ queryKey: ["kabupaten-booked-dates"] }),
      ]);
    },
    onError: (error) => {
      const bookingMsg = mapBookingErrorMessage(error);
      toast.error(bookingMsg ?? "Gagal mengajukan event: " + error.message);
    },
  });
}

export function useUpdateEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, historicalAuthorization, ...updates }: Partial<Event> & { id: string; historicalAuthorization?: { password: string } }) => {
      let existingEvent: Event | null = null;
      if (historicalAuthorization) {
        const { data: currentUserData, error: userError } = await supabase.auth.getUser();
        const currentUser = currentUserData.user;
        if (userError || !currentUser?.email) throw new Error("Session Anda telah berakhir. Silakan login kembali.");

        const { data: roleRows, error: roleError } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", currentUser.id);
        if (roleError || !roleRows?.some((row) => row.role === "admin_provinsi")) {
          await writeAuditLog({ action: "HISTORICAL_EVENT_EDIT_DENIED", actorId: currentUser.id, entityId: id, metadata: { result: "denied" } }).catch(() => undefined);
          throw new Error("Anda tidak memiliki kewenangan untuk mengedit event yang sudah lewat.");
        }

        const { data: event, error: eventError } = await supabase
          .from("events")
          .select("*")
          .eq("id", id)
          .single();
        if (eventError || !event) throw new Error("Event tidak ditemukan.");
        existingEvent = event as Event;
        const historical = Boolean(existingEvent.start_date && existingEvent.start_date < format(new Date(), "yyyy-MM-dd"));
        if (!historical) throw new Error("Event ini tidak lagi termasuk event historical.");

        const { error: reauthError } = await supabase.auth.signInWithPassword({
          email: currentUser.email,
          password: historicalAuthorization.password,
        });
        if (reauthError) throw new Error("Password tidak valid. Perubahan tidak disimpan.");
        await writeAuditLog({ action: "HISTORICAL_EVENT_STEP_UP_SUCCESS", actorId: currentUser.id, entityId: id, metadata: { result: "success" } });
      }

      let oldOrganizerId: string | null = null;
      let oldOrganizerName: string | null = null;
      if (Object.prototype.hasOwnProperty.call(updates, "organizer_user_id")) {
        const { data: currentEvent } = await supabase
          .from("events")
          .select("organizer_user_id, organizer:profiles!events_organizer_user_id_fkey(full_name)")
          .eq("id", id)
          .maybeSingle();
        oldOrganizerId = (currentEvent as { organizer_user_id?: string | null } | null)?.organizer_user_id ?? null;
        const organizerRelation = (currentEvent as { organizer?: { full_name?: string } | null } | null)?.organizer;
        oldOrganizerName = organizerRelation?.full_name ?? null;
      }

      const { data, error } = await supabase
        .from("events")
        .update(updates as never)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;

      if (
        Object.prototype.hasOwnProperty.call(updates, "organizer_user_id")
        && oldOrganizerId !== (updates.organizer_user_id ?? null)
      ) {
        const actorId = (await supabase.auth.getUser()).data.user?.id;
        if (actorId) {
          const newOrganizerId = updates.organizer_user_id ?? null;
          let newOrganizerName: string | null = null;
          if (newOrganizerId) {
            const { data: organizerProfile } = await supabase
              .from("profiles")
              .select("full_name")
              .eq("id", newOrganizerId)
              .maybeSingle();
            newOrganizerName = organizerProfile?.full_name ?? null;
          }
          await logEventAccessChange({
            eventId: id,
            actorId,
            oldOrganizerId,
            oldOrganizerName,
            newOrganizerId,
            newOrganizerName,
            reason: "Perubahan delegasi panitia penyelenggara event",
          });
        }
      }
      if (historicalAuthorization && existingEvent) {
        await writeAuditLog({
          action: "HISTORICAL_EVENT_UPDATED",
          actorId: (await supabase.auth.getUser()).data.user?.id ?? "",
          entityId: id,
          metadata: { result: "success", changed_fields: Object.keys(updates) },
          oldData: { name: existingEvent.name, start_date: existingEvent.start_date, end_date: existingEvent.end_date, location: existingEvent.location, category: existingEvent.category, description: existingEvent.description, kabupaten_kota_id: existingEvent.kabupaten_kota_id, status: existingEvent.status },
          newData: { name: data.name, start_date: data.start_date, end_date: data.end_date, location: data.location, category: data.category, description: data.description, kabupaten_kota_id: data.kabupaten_kota_id, status: data.status },
        });
      }
      return data;
    },
    onSuccess: (data) => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["event", data.id] }),
        queryClient.invalidateQueries({ queryKey: ["events", data.id] }),
        queryClient.invalidateQueries({ queryKey: ["organizer-events"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-events"] }),
        queryClient.invalidateQueries({ queryKey: ["pending-events-count"] }),
        queryClient.invalidateQueries({ queryKey: ["kabupaten-booked-dates"] }),
      ]);
      toast.success("Event berhasil diperbarui");
    },
    onError: (error) => {
      const bookingMsg = mapBookingErrorMessage(error);
      toast.error(bookingMsg ?? "Gagal memperbarui event: " + error.message);
    },
  });
}

export function useApproveEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, notes, userId }: { eventId: string; notes?: string; userId: string }) => {
      const { error } = await eventMutationRpcClient.rpc("approve_event_transactional_rpc", {
        p_event_id: eventId,
        p_notes: notes ?? null,
      });
      if (error) throw new Error(error.message);

      try {
        await issueEventRecommendation(eventId, userId);
      } catch (issueError) {
        console.error("Recommendation issuance during event approval failed:", issueError);
        throw new Error("Event disetujui, tetapi Surat Rekomendasi gagal diterbitkan. Silakan gunakan tindakan terbitkan ulang.");
      }

      try {
        const { error: notifyError } = await invokeServerTask(
          "send-event-notification",
          {
            body: {
              eventId,
              type: "approval",
              notificationStage: "issued",
              approvalNotes: notes
            },
          }
        );

        if (notifyError) {
          console.error("Failed to send approval notification:", notifyError);
        }
      } catch (err) {
        console.error("Error sending approval notification:", err);
      }
    },
    onSuccess: async (_, variables) => {
      // Get event details for notification
      const { data: eventData } = await supabase
        .from("events")
        .select("*")
        .eq("id", variables.eventId)
        .single();

      const event = eventData as (typeof eventData & { organizer_user_id?: string | null }) | null;
      const recipientIds = [...new Set([event?.created_by, event?.organizer_user_id].filter((id): id is string => Boolean(id)))];
      await Promise.all(recipientIds.map((userId) => createNotification({
          userId,
          type: "event",
          action: "approved",
          title: "Surat Rekomendasi Telah Terbit",
          message: `Pengajuan "${event?.name ?? "Event"}" telah disetujui. Surat Rekomendasi Resmi telah diterbitkan dan dikirim ke pemohon.`,
          entityType: "events",
          entityId: variables.eventId,
        }).catch((error: unknown) => {
          console.error("Event approval notification failed:", error);
        })),
      );
      
      toast.success("Event disetujui dan Surat Rekomendasi telah diterbitkan");
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-events"] }),
        queryClient.invalidateQueries({ queryKey: ["pending-events-count"] }),
        queryClient.invalidateQueries({ queryKey: ["event-approvals"] }),
        queryClient.invalidateQueries({ queryKey: ["event-recommendation-document"] }),
        queryClient.invalidateQueries({ queryKey: ["organizer-events"] }),
        queryClient.invalidateQueries({ queryKey: ["kabupaten-booked-dates"] }),
      ]);
    },
    onError: (error) => {
      toast.error("Gagal menyetujui event: " + error.message);
    },
  });
}

export function useRejectEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, notes, userId }: { eventId: string; notes: string; userId: string }) => {
      const { error } = await eventMutationRpcClient.rpc("reject_event_transactional_rpc", {
        p_event_id: eventId,
        p_reason: notes,
      });
      if (error) throw new Error(error.message);

      try {
        const { error: notificationError } = await invokeServerTask("send-event-notification", {
          body: { eventId, type: "rejection", rejectionReason: notes },
        });
        if (notificationError) console.error("Event rejection notification failed:", notificationError);
      } catch (error) {
        console.error("Event rejection notification failed:", error);
      }
    },
    onSuccess: async (_, variables) => {
      // Get event details for notification
      const { data: event } = await supabase
        .from("events")
        .select("name, created_by, organizer_user_id")
        .eq("id", variables.eventId)
        .single();

      const recipientIds = getEventNotificationRecipientIds(event);
      await Promise.all(recipientIds.map((userId) => createNotification({
          userId,
          type: "event",
          action: "rejected",
          title: "Event Ditolak",
          message: `Event "${event?.name ?? "Event"}" ditolak. Alasan: ${variables.notes}`,
          entityType: "events",
          entityId: variables.eventId,
        }).catch((error: unknown) => {
          console.error("Rejection in-app notification error:", error);
        })),
      );
      
      toast.success("Event ditolak");
    },
    onError: (error) => {
      toast.error("Gagal menolak event: " + error.message);
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-events"] }),
        queryClient.invalidateQueries({ queryKey: ["pending-events-count"] }),
        queryClient.invalidateQueries({ queryKey: ["event-approvals"] }),
        queryClient.invalidateQueries({ queryKey: ["organizer-events"] }),
        queryClient.invalidateQueries({ queryKey: ["kabupaten-booked-dates"] }),
      ]);
    },
  });
}

export function useCompleteEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, notes }: { eventId: string; notes?: string }) => {
      const { data, error } = await supabase.rpc("mark_event_completed", {
        p_event_id: eventId,
        p_notes: notes ?? null as unknown as string,
      });

      if (error) {
        const message = error.message || "";
        if (message.includes("UNAUTHORIZED_ACTOR")) {
          throw new Error("Sesi pengguna tidak valid. Silakan masuk kembali.");
        }
        if (message.includes("FORBIDDEN_EVENT_SCOPE")) {
          throw new Error("Anda tidak berwenang menyelesaikan event ini.");
        }
        if (message.includes("EVENT_NOT_FOUND")) {
          throw new Error("Event tidak ditemukan atau sudah tidak tersedia.");
        }
        if (message.includes("EVENT_NOT_COMPLETABLE")) {
          throw new Error("Event bukan dalam status yang dapat diselesaikan.");
        }
        throw new Error("Event gagal diselesaikan. Silakan coba lagi.");
      }

      try {
        await invokeServerTask("send-event-completion-notification", {
          body: { eventId },
        });
      } catch (notifyErr) {
        console.warn("Completion notification dispatch warning:", notifyErr);
      }

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["event-approvals"] });
      toast.success("Event ditandai selesai");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });
}

export function useDeleteEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, userId }: { eventId: string; userId: string }) => {
      // Get current event data for audit
      const { data: event } = await supabase
        .from("events")
        .select("name, status")
        .eq("id", eventId)
        .single();

      if (!event) throw new Error("Event tidak ditemukan");

      // Soft delete event
      const { error } = await supabase
        .from("events")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", eventId);

      if (error) throw error;

      // Log ke audit_logs
      await supabase.from("audit_logs").insert({
        entity_type: "event",
        entity_id: eventId,
        action: "DELETE",
        actor_id: userId,
        old_data: { deleted_at: null, name: event.name, status: event.status },
        new_data: { deleted_at: new Date().toISOString() },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["events"] });
      toast.success("Event berhasil dihapus");
    },
    onError: (error) => {
      toast.error("Gagal menghapus event: " + error.message);
    },
  });
}

// Helper function to get status display
// Restore a soft-deleted event (Admin Provinsi only)
export function useRestoreEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, userId }: { eventId: string; userId: string }) => {
      // Restore the event
      const { error } = await supabase
        .from("events")
        .update({ deleted_at: null })
        .eq("id", eventId);

      if (error) throw error;

      // Log ke audit_logs
      await supabase.from("audit_logs").insert({
        entity_type: "event",
        entity_id: eventId,
        action: "RESTORE",
        actor_id: userId,
        old_data: { deleted_at: "was_deleted" },
        new_data: { deleted_at: null },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["deleted-events"] });
      toast.success("Event berhasil dipulihkan");
    },
    onError: (error) => {
      toast.error("Gagal memulihkan event: " + error.message);
    },
  });
}

export interface DuplicateEvent {
  id: string;
  name: string;
  date: string;
  location: string | null;
  status: string | null;
  similarity_score: number;
}

// Check for exact duplicate events using the canonical database contract
export function useCheckDuplicateEvent() {
  return useMutation({
    mutationFn: async ({
      name,
      location,
      kabupatenKotaId,
    }: {
      name: string; 
      location: string;
      kabupatenKotaId: string;
    }) => {
      const { data, error } = await supabase.rpc("check_duplicate_event", {
        p_kota_id: kabupatenKotaId,
        p_location: location,
        p_name: name,
      });

      if (error) throw error;
      return data;
    },
  });
}

export function getEventStatusDisplay(status: EventStatus) {
  switch (status) {
    case "DIAJUKAN":
      return { label: "Diajukan", variant: "warning" as const, color: "text-yellow-600" };
    case "DISETUJUI":
      return { label: "Disetujui", variant: "success" as const, color: "text-green-600" };
    case "DITOLAK":
      return { label: "Ditolak", variant: "error" as const, color: "text-red-600" };
    case "SELESAI":
      return { label: "Selesai", variant: "info" as const, color: "text-blue-600" };
    default:
      return { label: status, variant: "neutral" as const, color: "text-muted-foreground" };
  }
}

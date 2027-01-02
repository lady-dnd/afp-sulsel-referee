import { Deno, createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";
import { getActiveWhatsAppProvider, sendWhatsAppTemplate } from "./_shared/whatsapp-template-delivery";
import { isPostgresUuid } from "@/lib/postgresUuid";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";
import { buildEventAssignmentWhatsApp, filterEligibleRefereesForAttachment, formatAssignedRefereesList } from "@/lib/eventRecommendation";
import { computeDocumentHash } from "@/lib/officialDocument";
import { filterEligibleOfficialsForAssignmentLetter } from "@/lib/pdf/refereeAssignmentLetterPdf";

const DEFAULT_PUBLIC_APP_URL = "https://afp-sulsel-referee.lovable.app";

export function resolveAppOrigin(req: Request): string {
  const origin = req.headers.get("origin")?.trim();
  if (origin) {
    try {
      const url = new URL(origin);
      if ((url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost")) && url.hostname !== "internal.task") return url.origin;
    } catch {}
  }
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost && (forwardedProto === "https" || forwardedProto === "http")) {
    try {
      const url = new URL(`${forwardedProto}://${forwardedHost}`);
      if (url.hostname !== "internal.task") return url.origin;
    } catch {}
  }
  try {
    const url = new URL(req.url);
    if (url.hostname !== "internal.task" && (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost"))) return url.origin;
  } catch {}
  for (const value of [Deno.env.get("APP_BASE_URL"), Deno.env.get("PUBLIC_APP_URL")]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if ((url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost")) && url.hostname !== "internal.task") return url.origin;
    } catch {}
  }
  return DEFAULT_PUBLIC_APP_URL;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim();
    const missingConfiguration = [
      !supabaseUrl ? "SUPABASE_URL" : null,
      !serviceRoleKey ? "SUPABASE_SERVICE_ROLE_KEY" : null,
      !anonKey ? "SUPABASE_ANON_KEY" : null,
    ].filter(Boolean);
    if (missingConfiguration.length > 0) {
      return new Response(JSON.stringify({
        error: `Konfigurasi server tidak lengkap: ${missingConfiguration.join(", ")}`,
      }), { status: 500, headers: corsHeaders });
    }

    const supabase = createClient(supabaseUrl!, serviceRoleKey!);
    const authorization = req.headers.get("authorization") ?? "";
    const callerToken = authorization.replace(/^Bearer\s+/i, "").trim();
    const supabaseUser = callerToken
      ? createClient(supabaseUrl!, anonKey!, {
          global: { headers: { Authorization: `Bearer ${callerToken}` } },
        })
      : supabase;
    const appOrigin = resolveAppOrigin(req);
    const caller = await resolveCaller(req, supabase);
    if (!caller) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
    if (!hasAnyRole(caller, ["super_admin", "admin_provinsi", "admin_kab_kota"])) {
      return new Response(JSON.stringify({
        error: "Forbidden",
        detail: "Akun tidak memiliki role super_admin, admin_provinsi, atau admin_kab_kota.",
      }), { status: 403, headers: corsHeaders });
    }

    const body = await req.json().catch(() => null) as {
      eventId?: string;
      resendMode?: "new_or_failed" | "all";
    } | null;
    const eventId = body?.eventId;
    const resendMode = body?.resendMode === "all" ? "all" : "new_or_failed";
    if (!isPostgresUuid(eventId)) {
      return new Response(JSON.stringify({ error: "Invalid eventId" }), { status: 400, headers: corsHeaders });
    }

    const { data: event, error: eventError } = await supabase
      .from("events")
      .select("*, tournament_scope, kabupaten_kota:kabupaten_kota!events_kabupaten_kota_id_fkey(name)")
      .eq("id", eventId)
      .single();
    if (eventError || !event) return new Response(JSON.stringify({ error: "Event not found" }), { status: 404, headers: corsHeaders });
    if (event.status !== "DISETUJUI" && event.status !== "SELESAI") {
      return new Response(JSON.stringify({ error: "Event is not approved" }), { status: 409, headers: corsHeaders });
    }
    if (!caller.roles.includes("super_admin")
      && !caller.roles.includes("admin_provinsi")
      && caller.roles.includes("admin_kab_kota")) {
      const eventScope = event.tournament_scope ?? "LOKAL_KABUPATEN";
      if (eventScope !== "LOKAL_KABUPATEN") {
        return new Response(JSON.stringify({
          error: "Forbidden",
          detail: "Event cakupan lintas wilayah, provinsi, atau nasional hanya dapat diselesaikan penugasannya oleh Admin Provinsi.",
        }), { status: 403, headers: corsHeaders });
      }
      if (event.kabupaten_kota_id !== caller.kabupatenKotaId) {
        return new Response(JSON.stringify({
          error: "Forbidden",
          detail: "Admin Kabupaten/Kota hanya dapat menyelesaikan penugasan event di wilayahnya sendiri.",
        }), { status: 403, headers: corsHeaders });
      }
    }

    const { data: assignments, error: assignmentsError } = await supabase
      .from("event_assignments")
      .select("id, referee_id, role, status, deleted_at, referee:referee_id(full_name, license_level, kabupaten_kota:kabupaten_kota_id(name))")
      .eq("event_id", eventId)
      .in("status", ["confirmed", "pending"])
      .is("deleted_at", null);
    if (assignmentsError) throw assignmentsError;

    const eligible = filterEligibleRefereesForAttachment(assignments ?? []);
    if (eligible.length === 0) {
      return new Response(JSON.stringify({
        error: "Minimal 1 wasit aktif (Menunggu Konfirmasi atau Dikonfirmasi) harus ditugaskan sebelum menyelesaikan penugasan.",
      }), { status: 422, headers: corsHeaders });
    }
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
      request_letter_number: event.request_letter_number ?? null,
      assigned_referees: eligible,
    };
    const contentHash = await computeDocumentHash(snapshot);

    const { data: existing, error: existingError } = await supabase
      .from("issued_documents")
      .select("id, document_number, verification_token, status")
      .eq("source_entity_type", "events")
      .eq("source_entity_id", eventId)
      .eq("document_type", "event_recommendation")
      .maybeSingle();
    if (existingError) throw existingError;

    let document: { document_number: string; verification_token: string } | null = null;
    if (!existing) {
      const { data, error } = await supabase.rpc("issue_official_document", {
        p_document_type: "event_recommendation",
        p_source_entity_type: "events",
        p_source_entity_id: eventId,
        p_snapshot: snapshot,
        p_content_hash: contentHash,
        p_issued_by: caller.user.id,
      });
      if (error) throw error;
      document = data as { document_number: string; verification_token: string };
    } else {
      if (existing.status === "revoked") return new Response(JSON.stringify({ error: "Recommendation document is revoked" }), { status: 409, headers: corsHeaders });
      const { error } = await supabaseUser.rpc("reissue_event_recommendation_rpc", {
        p_event_id: eventId,
        p_new_document_hash: contentHash,
        p_new_metadata: snapshot,
      });
      if (error) throw error;
      document = existing as { document_number: string; verification_token: string };
    }

    const assignmentLetterOfficials = filterEligibleOfficialsForAssignmentLetter(assignments ?? []);
    const assignmentLetterSnapshot = {
      name: event.name,
      start_date: event.start_date,
      end_date: event.end_date,
      location: event.location,
      kabupaten_kota: event.kabupaten_kota?.name ?? null,
      assigned_officials: assignmentLetterOfficials.map((official) => ({
        name: official.name,
        role: official.role,
        kabupaten_kota: official.asal,
        status: official.status,
      })),
    };
    const assignmentLetterHash = await computeDocumentHash(assignmentLetterSnapshot);
    const { data: assignmentLetterResult, error: assignmentLetterError } = await supabaseUser.rpc("issue_referee_assignment_letter_rpc", {
      p_event_id: eventId,
      p_content_hash: assignmentLetterHash,
      p_snapshot: assignmentLetterSnapshot,
    });
    if (assignmentLetterError) {
      return new Response(JSON.stringify({
        error: "Surat Tugas Wasit gagal diterbitkan.",
        detail: assignmentLetterError.message,
      }), { status: 500, headers: corsHeaders });
    }
    const assignmentLetter = assignmentLetterResult as { document_number?: string; verification_token?: string } | null;
    if (!assignmentLetter?.document_number || !assignmentLetter.verification_token) {
      throw new Error("Surat Tugas Wasit gagal diterbitkan");
    }

    const { error: eventUpdateError } = await supabase.from("events").update({
      recommendation_token: document.verification_token,
      recommendation_number: document.document_number,
      recommendation_status: "issued",
      referee_assignment_finalized_at: new Date().toISOString(),
      referee_assignment_finalized_by: caller.user.id,
      recommendation_stale_at: null,
      assignment_letter_stale_at: null,
    }).eq("id", eventId);
    if (eventUpdateError) {
      throw new Error(`Gagal memperbarui status penerbitan event setelah kedua surat diterbitkan: ${eventUpdateError.message}`);
    }

    const assignmentLetterNumber = assignmentLetter.document_number;
    const assignmentLetterToken = assignmentLetter.verification_token;
    const recommendationVerificationUrl = new URL(`/verify/${encodeURIComponent(document.verification_token)}`, appOrigin).toString();
    const assignmentLetterVerificationUrl = new URL(`/verify/${encodeURIComponent(assignmentLetterToken)}`, appOrigin).toString();
    const startDate = event.start_date || event.date;
    const endDate = event.end_date || startDate;
    const eventDates = startDate === endDate
      ? new Date(`${startDate}T12:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : `${new Date(`${startDate}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })} s.d. ${new Date(`${endDate}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}`;

    const assignedTeamList = formatAssignedRefereesList(
      eligible.map((referee) => ({ name: referee.fullName, role: referee.role })),
    );

    let organizerEmailStatus = "skipped";
    const organizerRecipientId = event.organizer_user_id || event.created_by || null;
    if (organizerRecipientId) {
      const { error: inAppError } = await supabase.from("notifications").insert({
        user_id: organizerRecipientId,
        title: "Surat Rekomendasi Resmi Telah Terbit",
        message: `Surat Rekomendasi "${event.name}" No. ${document.document_number} beserta lampiran daftar wasit telah diterbitkan.`,
        type: "event",
        entity_type: "events",
        entity_id: eventId,
        action: "approved",
      });
      if (inAppError) console.error("Organizer in-app notification failed:", inAppError.message);
    } else {
      console.warn("Organizer in-app notification skipped: recipient missing", { event_id: eventId });
    }

    const notificationDispatch = await supabase.functions.invoke("send-event-notification", {
      body: { eventId, type: "assignment_finalized" },
      headers: {
        Authorization: authorization,
        "x-app-origin": appOrigin,
      },
    }).catch((error) => ({ error, data: null }));
    if ("error" in notificationDispatch && notificationDispatch.error) {
      console.error("Organizer final notification failed:", notificationDispatch.error);
      organizerEmailStatus = "failed";
    } else if (!notificationDispatch.data?.success) {
      console.error("Organizer final notification reported failure:", notificationDispatch.data);
      organizerEmailStatus = "failed";
    } else {
      organizerEmailStatus = "sent";
    }

    let whatsappSent = 0;
    let whatsappFailed = 0;
    let whatsappSkipped = 0;
    let whatsappAlreadySent = 0;
    const refereeResults: Array<Record<string, unknown>> = [];
    const provider = await getActiveWhatsAppProvider(supabase);

    const eligibleAssignmentIds = (assignments ?? [])
      .filter((assignment) => assignment.deleted_at == null && ["confirmed", "pending"].includes(assignment.status))
      .map((assignment) => assignment.id);

    const existingNotificationByAssignment = new Map<string, { whatsapp_status: string | null }>();
    if (eligibleAssignmentIds.length > 0) {
      const { data: existingNotifs, error: existingNotifsError } = await supabase
        .from("assignment_notifications")
        .select("assignment_id, notification_kind, whatsapp_status")
        .in("assignment_id", eligibleAssignmentIds)
        .in("notification_kind", ["assignment_offer", "assignment_letter"]);
      if (existingNotifsError) {
        console.error("Failed to load existing assignment notifications:", existingNotifsError.message);
      } else {
        for (const row of existingNotifs ?? []) {
          existingNotificationByAssignment.set(`${row.assignment_id}:${row.notification_kind ?? "assignment_offer"}`, { whatsapp_status: row.whatsapp_status ?? null });
        }
      }
    }

    for (const assignment of assignments ?? []) {
      if (assignment.deleted_at != null || !["confirmed", "pending"].includes(assignment.status)) continue;
      const notificationKind = assignment.status === "confirmed" ? "assignment_letter" : "assignment_offer";
      const existingNotif = existingNotificationByAssignment.get(`${assignment.id}:${notificationKind}`);
      if (resendMode === "new_or_failed" && existingNotif?.whatsapp_status === "sent") {
        whatsappSkipped++;
        whatsappAlreadySent++;
        refereeResults.push({
          assignment_id: assignment.id,
          status: "skipped",
          reason: "ALREADY_SENT",
        });
        continue;
      }
      const referee = assignment.referee as { id?: string; full_name?: string; license_level?: string; kabupaten_kota?: { name?: string } } | null;
      if (!referee?.full_name) {
        whatsappSkipped++;
        refereeResults.push({ assignment_id: assignment.id, status: "skipped", reason: "REFEREE_NAME_MISSING" });
        const { error: persistError } = await supabase.from("assignment_notifications").upsert({
          assignment_id: assignment.id,
          notification_kind: notificationKind,
          whatsapp_status: "skipped",
          whatsapp_provider: provider,
          whatsapp_message_id: null,
          whatsapp_request_id: null,
          whatsapp_error_code: "REFEREE_NAME_MISSING",
          whatsapp_sent_at: null,
        }, { onConflict: "assignment_id,notification_kind" });
        if (persistError) console.error("Assignment letter status persistence failed:", persistError.message);
        continue;
      }
      const { data: contact } = await supabase.from("referee_contacts").select("whatsapp_number").eq("referee_id", assignment.referee_id).maybeSingle();
      const phone = normalizeWhatsAppNumber(contact?.whatsapp_number);
      if (!phone) {
        whatsappSkipped++;
        refereeResults.push({ referee_name: referee.full_name, status: "skipped", reason: "WHATSAPP_CONTACT_MISSING" });
        const { error: persistError } = await supabase.from("assignment_notifications").upsert({
          assignment_id: assignment.id,
          notification_kind: notificationKind,
          whatsapp_status: "skipped",
          whatsapp_provider: provider,
          whatsapp_message_id: null,
          whatsapp_request_id: null,
          whatsapp_error_code: "WHATSAPP_CONTACT_MISSING",
          whatsapp_sent_at: null,
        }, { onConflict: "assignment_id,notification_kind" });
        if (persistError) console.error("Assignment letter status persistence failed:", persistError.message);
        continue;
      }
      let deliveryStatus: "sent" | "failed" = "failed";
      let deliveryMessageId: string | null = null;
      let deliveryRequestId: number | null = null;
      let deliveryErrorCode: string | null = null;
      let deliveryProvider = provider;
      try {
        const confirmationUrl = new URL("/referee/events", appOrigin).toString();
        const template = assignment.status === "confirmed"
          ? buildEventAssignmentWhatsApp({
              refereeName: referee.full_name,
              role: assignment.role,
              eventName: event.name,
              eventDates,
              venue: event.location || "Lokasi belum ditentukan",
              documentNumber: assignmentLetterNumber,
              confirmationStatus: "confirmed",
              verificationUrl: assignmentLetterVerificationUrl,
              assignedTeamList,
              onegateTemplateId: Deno.env.get("ONEGATE_REFEREE_ASSIGNMENT_LETTER_TEMPLATE_ID")?.trim() || undefined,
            })
          : {
              metaTemplateName: "afp_sulsel_referee_assignment_offer",
              metaTemplateLanguage: "id",
              metaParameters: [
                { text: referee.full_name },
                { text: assignment.role },
                { text: event.name },
                { text: eventDates },
                { text: event.location || "Lokasi belum ditentukan" },
                { text: confirmationUrl },
              ],
              onegateTemplateId: Deno.env.get("ONEGATE_REFEREE_ASSIGNMENT_OFFER_TEMPLATE_ID")?.trim() || undefined,
              onegateVariables: {
                referee_name: referee.full_name,
                role: assignment.role,
                event_name: event.name,
                event_dates: eventDates,
                venue: event.location || "Lokasi belum ditentukan",
                confirmation_url: confirmationUrl,
                assigned_team_list: assignedTeamList,
              },
              text: `Halo *${referee.full_name}*, Anda menerima penugasan sebagai *${assignment.role}* pada kegiatan "${event.name}".\nPelaksanaan: ${eventDates}\nLokasi: ${event.location || "Lokasi belum ditentukan"}\nDaftar Wasit Bersama:\n${assignedTeamList}\nSilakan konfirmasi atau tolak penugasan di: ${confirmationUrl}\nSurat Tugas Wasit resmi dapat diunduh setelah penugasan Anda dikonfirmasi.`,
            };
        const result = await sendWhatsAppTemplate(provider, { phone, ...template });
        if (result.ok) {
          whatsappSent++;
          deliveryStatus = "sent";
          deliveryMessageId = result.messageId;
          deliveryRequestId = result.requestId && /^\d+$/.test(result.requestId) ? Number(result.requestId) : null;
          deliveryProvider = result.provider;
          refereeResults.push({ referee_name: referee.full_name, status: "sent", provider: result.provider, message_id: result.messageId, request_id: result.requestId });
        } else {
          whatsappFailed++;
          deliveryErrorCode = result.errorCode;
          deliveryProvider = result.provider;
          refereeResults.push({ referee_name: referee.full_name, status: "failed", error_code: result.errorCode });
        }
      } catch (error) {
        whatsappFailed++;
        deliveryErrorCode = "WHATSAPP_DELIVERY_FAILED";
        refereeResults.push({ referee_name: referee.full_name, status: "failed", error: error instanceof Error ? error.message : "unknown" });
      }
      const { error: persistError } = await supabase.from("assignment_notifications").upsert({
        assignment_id: assignment.id,
        notification_kind: notificationKind,
        whatsapp_status: deliveryStatus,
        whatsapp_provider: deliveryProvider,
        whatsapp_message_id: deliveryMessageId,
        whatsapp_request_id: deliveryRequestId,
        whatsapp_error_code: deliveryErrorCode,
        whatsapp_sent_at: deliveryStatus === "sent" ? new Date().toISOString() : null,
      }, { onConflict: "assignment_id,notification_kind" });
      if (persistError) console.error("Assignment letter status persistence failed:", persistError.message);
    }

    const { error: auditError } = await supabase.from("audit_logs").insert({
      action: "EVENT_REFEREE_ASSIGNMENT_FINALIZED",
      entity_type: "event",
      entity_id: eventId,
      actor_id: caller.user.id,
      metadata: {
        attached_referees: eligible.length,
        whatsapp_sent: whatsappSent,
        whatsapp_failed: whatsappFailed,
        whatsapp_skipped: whatsappSkipped,
        whatsapp_already_sent: whatsappAlreadySent,
        assignment_letter_number: assignmentLetterNumber,
        assignment_letter_token: assignmentLetterToken,
        provider: provider,
        organizer_notification: organizerEmailStatus,
        recommendation_verification_url: recommendationVerificationUrl,
        assignment_letter_verification_url: assignmentLetterVerificationUrl,
        referee_results: refereeResults,
      },
    });
    if (auditError) console.error("Audit log insert failed:", auditError.message);

    return new Response(JSON.stringify({
      success: true,
      documentNumber: document.document_number,
      verificationToken: document.verification_token,
      assignmentLetterNumber,
      assignmentLetterToken,
      attachedReferees: eligible.length,
      whatsappSent,
      whatsappFailed,
      whatsappSkipped,
      whatsappAlreadySent,
      organizerNotification: organizerEmailStatus,
      associationNotification: organizerEmailStatus,
      refereeResults,
    }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("finalize-event-referee-assignment failed:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Internal server error" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
};

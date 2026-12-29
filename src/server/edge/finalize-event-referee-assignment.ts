import { Deno, createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";
import { getActiveWhatsAppProvider, sendWhatsAppTemplate } from "./_shared/whatsapp-template-delivery";
import { isPostgresUuid } from "@/lib/postgresUuid";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";
import { buildEventAssignmentWhatsApp, filterEligibleRefereesForAttachment } from "@/lib/eventRecommendation";
import { computeDocumentHash } from "@/lib/officialDocument";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const caller = await resolveCaller(req, supabase);
    if (!caller) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
    if (!hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: corsHeaders });
    }

    const { eventId } = await req.json();
    if (!isPostgresUuid(eventId)) return new Response(JSON.stringify({ error: "Invalid eventId" }), { status: 400, headers: corsHeaders });

    const { data: event, error: eventError } = await supabase
      .from("events")
      .select("*, kabupaten_kota:kabupaten_kota!events_kabupaten_kota_id_fkey(name)")
      .eq("id", eventId)
      .single();
    if (eventError || !event) return new Response(JSON.stringify({ error: "Event not found" }), { status: 404, headers: corsHeaders });
    if (event.status !== "DISETUJUI" && event.status !== "SELESAI") {
      return new Response(JSON.stringify({ error: "Event is not approved" }), { status: 409, headers: corsHeaders });
    }
    if (caller.roles.includes("admin_kab_kota") && event.kabupaten_kota_id !== caller.kabupatenKotaId) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: corsHeaders });
    }

    const { data: assignments, error: assignmentsError } = await supabase
      .from("event_assignments")
      .select("id, referee_id, role, status, deleted_at, referee:referee_id(full_name, license_level, kabupaten_kota:kabupaten_kota_id(name))")
      .eq("event_id", eventId)
      .in("status", ["confirmed", "pending"])
      .is("deleted_at", null);
    if (assignmentsError) throw assignmentsError;

    const eligible = filterEligibleRefereesForAttachment(assignments ?? []);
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
      const { error } = await supabase.rpc("reissue_event_recommendation_rpc", {
        p_event_id: eventId,
        p_new_document_hash: contentHash,
        p_new_metadata: snapshot,
      });
      if (error) throw error;
      document = existing as { document_number: string; verification_token: string };
    }

    await supabase.from("events").update({
      recommendation_token: document.verification_token,
      recommendation_number: document.document_number,
      recommendation_status: "issued",
      referee_assignment_finalized_at: new Date().toISOString(),
      referee_assignment_finalized_by: caller.user.id,
    }).eq("id", eventId);

    const verificationUrl = new URL(`/verify/${encodeURIComponent(document.verification_token)}`, req.url).toString();
    const startDate = event.start_date || event.date;
    const endDate = event.end_date || startDate;
    const eventDates = startDate === endDate
      ? new Date(`${startDate}T12:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : `${new Date(`${startDate}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })} s.d. ${new Date(`${endDate}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}`;

    let organizerEmailStatus = "skipped";
    await supabase.from("notifications").insert({
      user_id: event.organizer_user_id || event.created_by,
      title: "Surat Rekomendasi Resmi Telah Terbit",
      message: `Surat Rekomendasi "${event.name}" No. ${document.document_number} beserta lampiran daftar wasit telah diterbitkan.`,
      type: "event",
      entity_type: "events",
      entity_id: eventId,
      action: "approved",
    }).then(({ error }) => { if (error) console.error("Organizer in-app notification failed:", error.message); });

    const notificationDispatch = await supabase.functions.invoke("send-event-notification", {
      body: { eventId, type: "approval", notificationStage: "issued" },
    }).catch((error) => ({ error }));
    if ("error" in notificationDispatch && notificationDispatch.error) {
      console.error("Organizer final notification failed:", notificationDispatch.error);
    } else {
      organizerEmailStatus = "sent";
    }

    let whatsappSent = 0;
    let whatsappFailed = 0;
    let whatsappSkipped = 0;
    const refereeResults: Array<Record<string, unknown>> = [];
    const provider = await getActiveWhatsAppProvider(supabase);

    for (const assignment of assignments ?? []) {
      if (assignment.deleted_at != null || !["confirmed", "pending"].includes(assignment.status)) continue;
      const referee = assignment.referee as { id?: string; full_name?: string; license_level?: string; kabupaten_kota?: { name?: string } } | null;
      if (!referee?.full_name) { whatsappSkipped++; continue; }
      const { data: contact } = await supabase.from("referee_contacts").select("whatsapp_number").eq("referee_id", assignment.referee_id).maybeSingle();
      const phone = normalizeWhatsAppNumber(contact?.whatsapp_number);
      if (!phone) {
        whatsappSkipped++;
        refereeResults.push({ referee_name: referee.full_name, status: "skipped", reason: "WHATSAPP_CONTACT_MISSING" });
        continue;
      }
      try {
        const template = buildEventAssignmentWhatsApp({
          refereeName: referee.full_name,
          role: assignment.role,
          eventName: event.name,
          eventDates,
          venue: event.location || "Lokasi belum ditentukan",
          documentNumber: document.document_number,
          confirmationStatus: assignment.status,
          verificationUrl,
          onegateTemplateId: Deno.env.get("ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID")?.trim() || undefined,
        });
        const result = await sendWhatsAppTemplate(provider, { phone, ...template });
        if (result.ok) {
          whatsappSent++;
          refereeResults.push({ referee_name: referee.full_name, status: "sent", provider: result.provider });
        } else {
          whatsappFailed++;
          refereeResults.push({ referee_name: referee.full_name, status: "failed", error_code: result.errorCode });
        }
      } catch (error) {
        whatsappFailed++;
        refereeResults.push({ referee_name: referee.full_name, status: "failed", error: error instanceof Error ? error.message : "unknown" });
      }
    }

    await supabase.from("audit_logs").insert({
      action: "EVENT_REFEREE_ASSIGNMENT_FINALIZED",
      entity_type: "event",
      entity_id: eventId,
      actor_id: caller.user.id,
      metadata: {
        attached_referees: eligible.length,
        whatsapp_sent: whatsappSent,
        whatsapp_failed: whatsappFailed,
        whatsapp_skipped: whatsappSkipped,
        organizer_notification: organizerEmailStatus,
        referee_results: refereeResults,
      },
    });

    return new Response(JSON.stringify({
      success: true,
      documentNumber: document.document_number,
      verificationToken: document.verification_token,
      attachedReferees: eligible.length,
      whatsappSent,
      whatsappFailed,
      whatsappSkipped,
      organizerNotification: organizerEmailStatus,
      refereeResults,
    }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("finalize-event-referee-assignment failed:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Internal server error" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
};

import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";
import { Resend } from "resend";
import { SMTPClient } from "@/server/edge-runtime";
import { getActiveWhatsAppProvider, sendWhatsAppTemplate } from "./_shared/whatsapp-template-delivery";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";
import {
  buildEventRecommendationApprovalWhatsApp,
  buildEventRecommendationWaitingWhatsApp,
  buildEventRejectionWhatsApp,
} from "@/lib/eventRecommendation";
import { buildAdminNewEventNotification } from "@/lib/adminNotifications";
import { dispatchAdminWhatsAppFanout } from "./_shared/admin-whatsapp-fanout";
import { resolveNotificationAppOrigin } from "./_shared/notification-origin";
import {
  buildRecommendationPdfPayload,
  generateEventRecommendationPdf,
  type VerifiedRecommendationDocument,
} from "@/lib/pdf/eventRecommendationPdf";
import {
  buildRefereeAssignmentLetterPayload,
  generateRefereeAssignmentLetterPdf,
  type VerifiedRefereeAssignmentDocument,
} from "@/lib/pdf/refereeAssignmentLetterPdf";
import {
  buildEventSubmissionEmail,
  buildEventApprovalEmail,
  buildAssignmentFinalizedAssociationEmail,
  buildEventRejectionEmail,
} from "@/lib/email/eventEmailTemplates";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-app-origin",
};

interface EventNotificationRequest {
  eventId: string;
  type: "submission" | "approval" | "approval_pending_referees" | "assignment_finalized" | "rejection";
  approvalNotes?: string;
  rejectionReason?: string;
  notificationStage?: "waiting_referee_assignment" | "issued";
}

interface EmailAttachment {
  filename: string;
  content: string;
  encoding: "base64";
  contentType: "application/pdf" | "application/octet-stream";
}

interface EmailSettings {
  email_provider: string;
  resend_api_key: string;
  smtp_host: string;
  smtp_port: string;
  smtp_user: string;
  smtp_password: string;
  smtp_secure: string;
  association_email: string;
  sender_email_name: string;
  sender_email_address: string;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let result = "";
  const chunkSize = 32 * 1024;
  let carry: number[] = [];

  const encodeTriplet = (first: number, second: number, third: number) => {
    result += alphabet[(first >> 2) & 0x3f];
    result += alphabet[((first & 0x03) << 4) | ((second >> 4) & 0x0f)];
    result += alphabet[((second & 0x0f) << 2) | ((third >> 6) & 0x03)];
    result += alphabet[third & 0x3f];
  };

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const end = Math.min(offset + chunkSize, bytes.length);
    for (let index = offset; index < end; index++) {
      carry.push(bytes[index]);
      if (carry.length === 3) {
        encodeTriplet(carry[0], carry[1], carry[2]);
        carry = [];
      }
    }
  }

  if (carry.length === 1) {
    const first = carry[0];
    result += alphabet[(first >> 2) & 0x3f];
    result += alphabet[(first & 0x03) << 4];
    result += "==";
  } else if (carry.length === 2) {
    const first = carry[0];
    const second = carry[1];
    result += alphabet[(first >> 2) & 0x3f];
    result += alphabet[((first & 0x03) << 4) | ((second >> 4) & 0x0f)];
    result += alphabet[(second & 0x0f) << 2];
    result += "=";
  }

  return result;
}

async function sendWithResend(
  apiKey: string,
  from: string,
  to: string,
  subject: string,
  html: string,
  attachments?: EmailAttachment[]
) {
  const resend = new Resend(apiKey);
  const payload = { from, to: [to], subject, html, ...(attachments?.length ? { attachments } : {}) };
  const { data, error } = await resend.emails.send(payload);
  if (error) throw new Error(error.message);
  return data;
}

async function sendWithSMTP(
  settings: EmailSettings,
  to: string,
  subject: string,
  html: string,
  attachments?: EmailAttachment[]
) {
  const client = new SMTPClient({
    connection: {
      hostname: settings.smtp_host,
      port: parseInt(settings.smtp_port) || 587,
      tls: settings.smtp_secure === "ssl" || settings.smtp_secure === "true",
      auth: { username: settings.smtp_user, password: settings.smtp_password },
    },
  });
  try {
    return await client.send({
      from: `${settings.sender_email_name} <${settings.sender_email_address}>`,
      to,
      subject,
      html,
      attachments,
    });
  } finally {
    await client.close();
  }
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const caller = await resolveCaller(req, supabase);
    if (!caller) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (!hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota", "panitia"])) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const { data: settings, error: settingsError } = await supabase
      .from("public_application_settings")
      .select("key, value")
      .in("key", ["email_provider", "association_email", "sender_email_name", "sender_email_address"]);

    if (settingsError) {
      console.error("Failed to fetch settings:", settingsError);
    }

    // Parse settings to map
    const settingsMap = settings?.reduce((acc, s) => {
      acc[s.key] = s.value || "";
      return acc;
    }, {} as Record<string, string>) || {};

    const emailSettings: EmailSettings = {
      email_provider: settingsMap.email_provider === "smtp" ? "smtp" : "resend",
      resend_api_key: Deno.env.get("RESEND_API_KEY") || "",
      smtp_host: Deno.env.get("SMTP_HOST") || "",
      smtp_port: Deno.env.get("SMTP_PORT") || "587",
      smtp_user: Deno.env.get("SMTP_USER") || "",
      smtp_password: Deno.env.get("SMTP_PASSWORD") || "",
      smtp_secure: Deno.env.get("SMTP_SECURE") || "tls",
      association_email: settingsMap.association_email || "sulsel.afp@gmail.com",
      sender_email_name: settingsMap.sender_email_name || "AFP Sulsel",
      sender_email_address: settingsMap.sender_email_address || "onboarding@resend.dev",
    };

    // Check if email is configured
    const isEmailConfigured = emailSettings.email_provider === "resend" 
      ? !!emailSettings.resend_api_key
      : !!(emailSettings.smtp_host && emailSettings.smtp_user && emailSettings.smtp_password);

    const senderEmail = `${emailSettings.sender_email_name} <${emailSettings.sender_email_address}>`;
    const { eventId, type = "submission", approvalNotes, rejectionReason, notificationStage }: EventNotificationRequest = await req.json();

    if (type === "approval" && notificationStage !== "waiting_referee_assignment" && notificationStage !== "issued") {
      return new Response(JSON.stringify({ success: false, error: "notificationStage is required for approval notifications" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (type === "approval_pending_referees" && notificationStage && notificationStage !== "waiting_referee_assignment") {
      return new Response(JSON.stringify({ success: false, error: "Invalid notificationStage for pending-referee approval" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const effectiveNotificationStage = type === "approval_pending_referees"
      ? "waiting_referee_assignment"
      : notificationStage;

    if ((type === "approval" || type === "approval_pending_referees" || type === "rejection") && !hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fetch event data with related info
    const { data: event, error: eventError } = await supabase
      .from("events")
      .select(`
        *,
        creator:created_by (id, full_name),
        kabupaten_kota:kabupaten_kota_id (name)
      `)
      .eq("id", eventId)
      .single();

    if (eventError || !event) {
      console.error("Event not found:", eventError);
      return new Response(
        JSON.stringify({ error: "Event not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if ((type === "approval" || type === "approval_pending_referees") && (event.status !== "DISETUJUI" && event.status !== "SELESAI")) {
      return new Response(JSON.stringify({ error: "Event is not approved" }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (type === "rejection" && event.status !== "DITOLAK") {
      return new Response(JSON.stringify({ error: "Event is not rejected" }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const eventWithRecommendation = event as typeof event & {
      applicant_name?: string | null;
      applicant_organization?: string | null;
      organizer_user_id?: string | null;
      applicant_phone?: string | null;
      recommendation_token?: string | null;
      recommendation_number?: string | null;
    };

    if (
      type === "approval"
      && effectiveNotificationStage === "issued"
      && (!eventWithRecommendation.recommendation_token || !eventWithRecommendation.recommendation_number)
    ) {
      return new Response(JSON.stringify({ error: "Recommendation document is not issued" }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (
      caller.roles.includes("admin_kab_kota") &&
      event.kabupaten_kota_id !== caller.kabupatenKotaId
    ) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (caller.roles.includes("panitia") && event.created_by !== caller.user.id) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let applicantEmail: string | null = null;
    let applicantPhone: string | null = null;
    if (type === "approval" || type === "approval_pending_referees") {
      const { data: contact, error: contactError } = await supabase
        .from("event_applicant_contacts" as never)
        .select("applicant_phone, applicant_email")
        .eq("event_id", eventId)
        .maybeSingle();

      if (contactError) throw contactError;
      const applicantContact = contact as {
        applicant_phone?: string | null;
        applicant_email?: string | null;
      } | null;
      applicantEmail = applicantContact?.applicant_email ?? null;
      applicantPhone = applicantContact?.applicant_phone ?? null;
    }

    // Format event date
    const eventDate = new Date(event.date).toLocaleDateString("id-ID", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    let recipientEmail: string | null;
    let emailSubject: string;
    let emailHtml: string;
    let attachments: EmailAttachment[] = [];

    if (type === "submission") {
      recipientEmail = emailSettings.association_email;

      // Download document if exists
      if (event.document_path) {
        const { data: fileData, error: downloadError } = await supabase.storage
          .from("documents")
          .download(event.document_path);

        if (downloadError) {
          console.error("Failed to download document:", downloadError);
        } else if (fileData) {
          const arrayBuffer = await fileData.arrayBuffer();
          const base64Content = bytesToBase64(new Uint8Array(arrayBuffer));
          const filename = event.document_path.split("/").pop() || "surat-permohonan";
          
          attachments.push({
            filename,
            content: base64Content,
            encoding: "base64",
            contentType: filename.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream",
          });
        }
      }

      const submissionTemplate = buildEventSubmissionEmail({
        eventName: event.name,
        organizerName: event.creator?.full_name || "Penyelenggara tidak diketahui",
        category: event.category || undefined,
        kabupatenKota: event.kabupaten_kota?.name || undefined,
        dateRange: eventDate,
        venue: event.location || undefined,
        applicationLetterNumber: event.request_letter_number || undefined,
        attachmentNote: attachments.length > 0
          ? "Surat Pengajuan Pemohon terlampir dalam email ini."
          : "Surat Pengajuan Pemohon tidak tersedia sebagai lampiran.",
        reviewUrl: new URL(`/events/${encodeURIComponent(eventId)}`, resolveNotificationAppOrigin(req)).toString(),
      });
      emailSubject = submissionTemplate.subject;
      emailHtml = submissionTemplate.html;
    } else if (type === "approval" || type === "approval_pending_referees") {
      recipientEmail = applicantEmail?.trim() || null;
      const recipientUserId = eventWithRecommendation.organizer_user_id || event.created_by;
      if (!recipientEmail && recipientUserId) {
        const { data: userData } = await supabase.auth.admin.getUserById(recipientUserId);
        recipientEmail = userData?.user?.email ?? null;
      }

      const applicantName = eventWithRecommendation.applicant_name || event.creator?.full_name || "Panitia";
      const verificationUrl = eventWithRecommendation.recommendation_token
        ? new URL(`/verify/${encodeURIComponent(eventWithRecommendation.recommendation_token)}`, resolveNotificationAppOrigin(req)).toString()
        : "";
      if (effectiveNotificationStage === "issued") {
        const { data: recommendationDocument, error: recommendationDocumentError } = await supabase
          .from("issued_documents")
          .select("document_number, issued_at, content_hash, snapshot")
          .eq("source_entity_type", "events")
          .eq("source_entity_id", eventId)
          .eq("document_type", "event_recommendation")
          .maybeSingle();
        if (recommendationDocumentError) throw recommendationDocumentError;
        if (recommendationDocument) {
          const payload = buildRecommendationPdfPayload(
            recommendationDocument as unknown as VerifiedRecommendationDocument,
            eventWithRecommendation.recommendation_token || "",
            verificationUrl,
          );
          const pdf = await generateEventRecommendationPdf(payload);
          attachments.push({
            filename: `Surat-Rekomendasi-${eventWithRecommendation.recommendation_number || eventId}.pdf`,
            content: bytesToBase64(pdf),
            encoding: "base64",
            contentType: "application/pdf",
          });
        }
      }
      const approvalTemplate = buildEventApprovalEmail({
        eventName: event.name,
        organizerName: applicantName,
        recommendationNumber: eventWithRecommendation.recommendation_number || undefined,
        dateRange: eventDate,
        venue: event.location || undefined,
        approvalNotes: approvalNotes || undefined,
        waitingRefereeAssignment: effectiveNotificationStage === "waiting_referee_assignment",
        verificationUrl,
      });
      emailSubject = approvalTemplate.subject;
      emailHtml = approvalTemplate.html;
    } else if (type === "assignment_finalized") {
      recipientEmail = emailSettings.association_email;

      const { data: recommendationDocument, error: recommendationDocumentError } = await supabase
        .from("issued_documents")
        .select("document_number, verification_token, issued_at, content_hash, snapshot")
        .eq("source_entity_type", "events")
        .eq("source_entity_id", eventId)
        .eq("document_type", "event_recommendation")
        .maybeSingle();
      if (recommendationDocumentError) throw recommendationDocumentError;

      const { data: assignmentDocument, error: assignmentDocumentError } = await supabase
        .from("issued_documents")
        .select("document_number, verification_token, issued_at, content_hash, snapshot")
        .eq("source_entity_type", "events")
        .eq("source_entity_id", eventId)
        .eq("document_type", "referee_assignment_letter")
        .maybeSingle();
      if (assignmentDocumentError) throw assignmentDocumentError;

      if (recommendationDocument) {
        const recommendationUrl = new URL(`/verify/${encodeURIComponent(recommendationDocument.verification_token)}`, resolveNotificationAppOrigin(req)).toString();
        const payload = buildRecommendationPdfPayload(
          recommendationDocument as unknown as VerifiedRecommendationDocument,
          recommendationDocument.verification_token,
          recommendationUrl,
        );
        const pdf = await generateEventRecommendationPdf(payload);
        attachments.push({
          filename: `Surat-Rekomendasi-${recommendationDocument.document_number}.pdf`,
          content: bytesToBase64(pdf),
          encoding: "base64",
          contentType: "application/pdf",
        });
      }

      if (assignmentDocument) {
        const assignmentUrl = new URL(`/verify/${encodeURIComponent(assignmentDocument.verification_token)}`, resolveNotificationAppOrigin(req)).toString();
        const payload = buildRefereeAssignmentLetterPayload(
          assignmentDocument as unknown as VerifiedRefereeAssignmentDocument,
          assignmentDocument.verification_token,
          assignmentUrl,
        );
        const pdf = await generateRefereeAssignmentLetterPdf(payload);
        attachments.push({
          filename: `Surat-Tugas-Wasit-${assignmentDocument.document_number}.pdf`,
          content: bytesToBase64(pdf),
          encoding: "base64",
          contentType: "application/pdf",
        });
      }

      const { data: assignmentRows, error: assignmentRowsError } = await supabase
        .from("event_assignments")
        .select("role, status, deleted_at, referee:referee_id(full_name)")
        .eq("event_id", eventId)
        .is("deleted_at", null)
        .in("status", ["confirmed", "pending"]);
      if (assignmentRowsError) throw assignmentRowsError;

      const referees = (assignmentRows ?? []).flatMap((assignment) => {
        const referee = assignment.referee && typeof assignment.referee === "object"
          ? assignment.referee as { full_name?: string }
          : null;
        const name = referee?.full_name?.trim();
        if (!name) return [];
        return [{
          name,
          roleLabel: typeof assignment.role === "string" ? assignment.role : undefined,
          status: assignment.status as "confirmed" | "pending" | string,
        }];
      });

      const verificationUrl = assignmentDocument?.verification_token
        ? new URL(`/verify/${encodeURIComponent(assignmentDocument.verification_token)}`, resolveNotificationAppOrigin(req)).toString()
        : recommendationDocument?.verification_token
          ? new URL(`/verify/${encodeURIComponent(recommendationDocument.verification_token)}`, resolveNotificationAppOrigin(req)).toString()
          : undefined;
      const assignmentTemplate = buildAssignmentFinalizedAssociationEmail({
        eventName: event.name,
        organizerName: eventWithRecommendation.applicant_organization || event.creator?.full_name || "Penyelenggara tidak diketahui",
        kabupatenKota: event.kabupaten_kota?.name || undefined,
        dateRange: eventDate,
        venue: event.location || undefined,
        recommendationNumber: recommendationDocument?.document_number || undefined,
        assignmentLetterNumber: assignmentDocument?.document_number || undefined,
        referees,
        verificationUrl,
      });
      emailSubject = assignmentTemplate.subject;
      emailHtml = assignmentTemplate.html;
    } else {
      recipientEmail = applicantEmail?.trim() || null;
      const recipientUserId = eventWithRecommendation.organizer_user_id || event.created_by;
      if (!recipientEmail && recipientUserId) {
        const { data: userData } = await supabase.auth.admin.getUserById(recipientUserId);
        recipientEmail = userData?.user?.email ?? null;
      }

      const applicantName = eventWithRecommendation.applicant_name || event.creator?.full_name || "Panitia";
      const rejectionTemplate = buildEventRejectionEmail({
        eventName: event.name,
        organizerName: applicantName,
        rejectionReason: rejectionReason || undefined,
        dashboardUrl: new URL("/events", resolveNotificationAppOrigin(req)).toString(),
      });
      emailSubject = rejectionTemplate.subject;
      emailHtml = rejectionTemplate.html;
    }

    let emailId: string | null = null;
    let emailStatus: "sent" | "failed" | "skipped" = "skipped";
    let emailClaimId: string | null = null;
    let notificationKind: "submission_association" | "approval_applicant" | "assignment_finalized_association" | null = null;

    if (type === "submission") notificationKind = "submission_association";
    if (type === "approval" && effectiveNotificationStage === "issued") notificationKind = "approval_applicant";
    if (type === "assignment_finalized") notificationKind = "assignment_finalized_association";

    if (notificationKind && recipientEmail) {
      const { data: claimRows, error: claimError } = await supabase.rpc("claim_event_email_notification", {
        p_event_id: eventId,
        p_notification_kind: notificationKind,
        p_recipient_email: recipientEmail,
      });
      if (claimError) throw claimError;
      const claim = Array.isArray(claimRows) ? claimRows[0] : null;
      if (!claim?.claimed) {
        if (claim?.current_status === "sent") {
          return new Response(JSON.stringify({ success: true, emailStatus: "already_sent", skippedDuplicate: true }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        if (claim?.current_status === "processing") {
          return new Response(JSON.stringify({ success: true, emailStatus: "in_progress", skippedDuplicate: true }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }
      emailClaimId = typeof claim?.id === "string" ? claim.id : null;
    }

    if (isEmailConfigured && recipientEmail) {
      try {
        const emailResult = emailSettings.email_provider === "smtp"
          ? await sendWithSMTP(emailSettings, recipientEmail, emailSubject, emailHtml, attachments)
          : await sendWithResend(
              emailSettings.resend_api_key,
              senderEmail,
              recipientEmail,
              emailSubject,
              emailHtml,
              attachments.length > 0 ? attachments : undefined,
            );
        emailId = typeof emailResult?.id === "string" ? emailResult.id : null;
        emailStatus = "sent";
      } catch (error) {
        emailStatus = "failed";
        console.error("Event notification email failed:", error instanceof Error ? error.message : "unknown");
      }
    }

    if (emailClaimId) {
      const { error: finalizeError } = await supabase.rpc("finalize_event_email_notification", {
        p_id: emailClaimId,
        p_status: emailStatus,
        p_provider: emailStatus === "skipped" ? null : emailSettings.email_provider,
        p_provider_message_id: emailId,
        p_last_error: emailStatus === "failed" ? "Email service failed to deliver the notification." : null,
      });
      if (finalizeError) console.error("Email notification finalization failed:", finalizeError.message);
    }

    if (type === "submission") {
      try {
        const content = buildAdminNewEventNotification({
          eventName: event.name,
          organizerName: event.creator?.full_name || "Penyelenggara tidak diketahui",
          regionName: event.kabupaten_kota?.name || "belum ditentukan",
          startDate: event.start_date || event.date,
          category: event.category || "",
          reviewUrl: new URL(`/events/${encodeURIComponent(eventId)}`, resolveNotificationAppOrigin(req)).toString(),
        });
        await dispatchAdminWhatsAppFanout({
          supabase,
          notificationType: "event_submission_pending",
          entityId: eventId,
          kabupatenKotaId: event.kabupaten_kota_id ?? null,
          content,
          metaTemplateName: "afp_sulsel_admin_event_pending",
          onegateTemplateId: Deno.env.get("ONEGATE_ADMIN_EVENT_PENDING_TEMPLATE_ID")?.trim() || undefined,
        });
      } catch {
        console.warn("Admin event submission WhatsApp fan-out failed", { event_id: eventId });
      }
    }

    if (type === "approval" || type === "approval_pending_referees") {
      const verificationToken = eventWithRecommendation.recommendation_token;
      const documentNumber = eventWithRecommendation.recommendation_number;
      const applicantName = eventWithRecommendation.applicant_name || event.creator?.full_name || "Panitia";
      const verificationUrl = verificationToken
        ? new URL(`/verify/${encodeURIComponent(verificationToken)}`, resolveNotificationAppOrigin(req)).toString()
        : "";
      let whatsappStatus: "sent" | "failed" | "skipped" = "skipped";
      let whatsappProvider: string | null = null;
      let whatsappErrorCode: string | null = null;

      if (!applicantPhone && event.created_by) {
        const { data: contact, error: contactError } = await supabase
          .from("referee_contacts")
          .select("whatsapp_number")
          .eq("referee_id", event.created_by)
          .maybeSingle();
        if (contactError) console.error("Applicant WhatsApp fallback lookup failed:", contactError.message);
        applicantPhone = contact?.whatsapp_number ?? null;
      }

      const normalizedPhone = normalizeWhatsAppNumber(applicantPhone);
      if (normalizedPhone && effectiveNotificationStage === "waiting_referee_assignment") {
        try {
          const provider = await getActiveWhatsAppProvider(supabase);
          const startDate = event.start_date || event.date;
          const endDate = event.end_date || startDate;
          const eventDates = startDate === endDate
            ? new Date(`${startDate}T12:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
            : `${new Date(`${startDate}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })} s.d. ${new Date(`${endDate}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}`;
          const template = buildEventRecommendationWaitingWhatsApp({
            applicantName,
            eventName: event.name,
            eventDates,
            venue: event.location || "Lokasi belum ditentukan",
            onegateTemplateId:
              Deno.env.get("ONEGATE_EVENT_APPROVED_PENDING_REF_TEMPLATE_ID")?.trim() ||
              undefined,
          });
          const result = await sendWhatsAppTemplate(provider, {
            phone: normalizedPhone,
            ...template,
          });
          whatsappStatus = result.ok ? "sent" : "failed";
          whatsappProvider = result.provider;
          whatsappErrorCode = result.ok ? null : result.errorCode;
        } catch (error) {
          whatsappStatus = "failed";
          whatsappErrorCode = "WHATSAPP_DELIVERY_FAILED";
          console.error("Waiting referee assignment WhatsApp delivery failed:", error instanceof Error ? error.message : "unknown");
        }
      } else if (normalizedPhone && verificationToken && documentNumber) {
        try {
          const provider = await getActiveWhatsAppProvider(supabase);
          const template = buildEventRecommendationApprovalWhatsApp({
            applicantName,
            eventName: event.name,
            documentNumber,
            verificationUrl,
            onegateTemplateId:
              Deno.env.get("ONEGATE_RECOMMENDATION_TEMPLATE_ID")?.trim() ||
              Deno.env.get("ONEGATE_EVENT_APPROVAL_TEMPLATE_ID")?.trim() ||
              undefined,
          });
          const result = await sendWhatsAppTemplate(provider, {
            phone: normalizedPhone,
            ...template,
          });
          whatsappStatus = result.ok ? "sent" : "failed";
          whatsappProvider = result.provider;
          whatsappErrorCode = result.ok ? null : result.errorCode;
        } catch (error) {
          whatsappStatus = "failed";
          whatsappErrorCode = "WHATSAPP_DELIVERY_FAILED";
          console.error("Event recommendation WhatsApp delivery failed:", error instanceof Error ? error.message : "unknown");
        }
      } else if (!normalizedPhone) {
        whatsappStatus = "skipped";
        whatsappErrorCode = "WHATSAPP_CONTACT_MISSING";
      } else {
        whatsappStatus = "failed";
        whatsappErrorCode = "RECOMMENDATION_DOCUMENT_MISSING";
      }

      const { error: auditError } = await supabase.from("audit_logs").insert({
        action: type === "approval_pending_referees"
          ? "EVENT_APPROVED_PENDING_REFEREE_NOTIFICATION_DISPATCHED"
          : "EVENT_RECOMMENDATION_NOTIFICATION_DISPATCHED",
        entity_type: "event",
        entity_id: eventId,
        actor_id: caller.user.id,
        metadata: {
          document_number: documentNumber,
          email_status: emailStatus,
          whatsapp_status: whatsappStatus,
          whatsapp_provider: whatsappProvider,
          whatsapp_error_code: whatsappErrorCode,
        },
      });
      if (auditError) console.error("Event recommendation notification audit failed:", auditError.message);

      const notificationSent = emailStatus === "sent" || whatsappStatus === "sent";
      return new Response(JSON.stringify({
        success: notificationSent,
        emailStatus,
        emailSent: emailStatus === "sent",
        emailId,
        whatsappStatus,
        whatsappProvider,
        ...(!notificationSent ? { warning: "All configured notification channels failed or were skipped." } : {}),
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (type === "rejection") {
      const applicantName = eventWithRecommendation.applicant_name || event.creator?.full_name || "Panitia";
      const organizerUserId = eventWithRecommendation.organizer_user_id || event.created_by;
      let whatsappStatus: "sent" | "failed" | "skipped" = "skipped";
      let whatsappProvider: string | null = null;
      let whatsappErrorCode: string | null = null;
      let applicantPhone = eventWithRecommendation.applicant_phone ?? null;

      try {
        if (!applicantPhone && organizerUserId) {
          const { data: contact, error: contactError } = await supabase
            .from("account_registration_contacts")
            .select("whatsapp_number")
            .eq("user_id", organizerUserId)
            .maybeSingle();
          if (contactError) throw new Error("Organizer WhatsApp contact lookup failed");
          applicantPhone = contact?.whatsapp_number ?? null;
        }

        const normalizedPhone = normalizeWhatsAppNumber(applicantPhone);
        if (!normalizedPhone) {
          whatsappStatus = "skipped";
          whatsappErrorCode = "WHATSAPP_CONTACT_MISSING";
        } else {
          const provider = await getActiveWhatsAppProvider(supabase);
          const template = buildEventRejectionWhatsApp({
            applicantName,
            eventName: event.name,
            rejectionReason: rejectionReason || "Tidak ada alasan yang diberikan.",
            onegateTemplateId: Deno.env.get("ONEGATE_EVENT_REJECTION_TEMPLATE_ID")?.trim() || undefined,
          });
          const delivery = await sendWhatsAppTemplate(provider, { phone: normalizedPhone, ...template });
          whatsappStatus = delivery.ok ? "sent" : "failed";
          whatsappProvider = delivery.provider;
          whatsappErrorCode = delivery.ok ? null : delivery.errorCode;
        }
      } catch {
        whatsappStatus = "failed";
        whatsappErrorCode = "WHATSAPP_DELIVERY_FAILED";
        console.warn("Event rejection WhatsApp delivery failed");
      }

      const { error: auditError } = await supabase.from("audit_logs").insert({
        action: "EVENT_REJECTION_NOTIFICATION_DISPATCHED",
        entity_type: "event",
        entity_id: eventId,
        actor_id: caller.user.id,
        metadata: {
          email_status: emailStatus,
          whatsapp_status: whatsappStatus,
          whatsapp_provider: whatsappProvider,
          whatsapp_error_code: whatsappErrorCode,
        },
      });
      if (auditError) console.error("Event rejection notification audit failed");

      const notificationSent = emailStatus === "sent" || whatsappStatus === "sent";
      return new Response(JSON.stringify({
        success: notificationSent,
        emailStatus,
        emailSent: emailStatus === "sent",
        emailId,
        whatsappStatus,
        whatsappProvider,
        ...(!notificationSent ? { warning: "All configured notification channels failed or were skipped." } : {}),
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (!isEmailConfigured) {
      console.warn("Email not configured - skipping event submission notification");
      return new Response(JSON.stringify({ success: true, warning: "Email service not configured - notification skipped", emailSent: false }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        success: emailStatus === "sent",
        recipientEmail,
        emailId,
        emailStatus,
        emailSent: emailStatus === "sent",
        ...(emailStatus !== "sent"
          ? { warning: emailStatus === "failed" ? "Email service failed to deliver the notification." : "Email notification was skipped because delivery was unavailable." }
          : {}),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in send-event-notification:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};
export { handler };
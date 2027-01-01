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

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-app-origin",
};

interface EventNotificationRequest {
  eventId: string;
  type: "submission" | "approval" | "approval_pending_referees" | "rejection";
  approvalNotes?: string;
  rejectionReason?: string;
  notificationStage?: "waiting_referee_assignment" | "issued";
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

async function sendWithResend(
  apiKey: string,
  from: string,
  to: string,
  subject: string,
  html: string,
  attachments?: { filename: string; content: string }[]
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
  attachments?: { filename: string; content: string }[]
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

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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
    let attachments: { filename: string; content: string }[] = [];

    if (type === "submission") {
      recipientEmail = emailSettings.association_email;
      emailSubject = `[Pengajuan Event] ${event.name}`;

      // Download document if exists
      if (event.document_path) {
        const { data: fileData, error: downloadError } = await supabase.storage
          .from("documents")
          .download(event.document_path);

        if (downloadError) {
          console.error("Failed to download document:", downloadError);
        } else if (fileData) {
          const arrayBuffer = await fileData.arrayBuffer();
          const base64Content = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
          const filename = event.document_path.split("/").pop() || "surat-permohonan";
          
          attachments.push({
            filename,
            content: base64Content,
          });
        }
      }

      emailHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: #1a56db; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
            .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; }
            .footer { background: #f3f4f6; padding: 15px; text-align: center; font-size: 12px; color: #6b7280; border-radius: 0 0 8px 8px; }
            .info-row { display: flex; margin-bottom: 10px; padding: 10px; background: white; border-radius: 4px; }
            .info-label { font-weight: bold; width: 150px; color: #374151; }
            .info-value { flex: 1; }
            h1 { margin: 0; font-size: 24px; }
            h2 { color: #1f2937; margin-top: 0; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>🏆 Pengajuan Event Baru</h1>
            </div>
            <div class="content">
              <h2>Detail Event</h2>
              <div class="info-row">
                <span class="info-label">Nama Event:</span>
                <span class="info-value">${event.name}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Tanggal:</span>
                <span class="info-value">${eventDate}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Lokasi:</span>
                <span class="info-value">${event.location || "-"}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Kabupaten/Kota:</span>
                <span class="info-value">${event.kabupaten_kota?.name || "-"}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Kategori:</span>
                <span class="info-value">${event.category || "-"}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Diajukan oleh:</span>
                <span class="info-value">${event.creator?.full_name || "-"}</span>
              </div>
              ${event.description ? `
              <div class="info-row" style="flex-direction: column;">
                <span class="info-label">Deskripsi:</span>
                <span class="info-value" style="margin-top: 5px;">${event.description}</span>
              </div>
              ` : ""}
              ${attachments.length > 0 ? `
              <p style="margin-top: 15px; padding: 10px; background: #dbeafe; border-radius: 4px; color: #1e40af;">
                📎 Surat permohonan terlampir dalam email ini.
              </p>
              ` : ""}
            </div>
            <div class="footer">
              <p>Email ini dikirim otomatis dari Sistem Manajemen Wasit AFP Sulsel</p>
              <p>© ${new Date().getFullYear()} Asosiasi Futsal Provinsi - Sulawesi Selatan</p>
            </div>
          </div>
        </body>
        </html>
      `;
    } else if (type === "approval" || type === "approval_pending_referees") {
      recipientEmail = applicantEmail?.trim() || null;
      const recipientUserId = eventWithRecommendation.organizer_user_id || event.created_by;
      if (!recipientEmail && recipientUserId) {
        const { data: userData } = await supabase.auth.admin.getUserById(recipientUserId);
        recipientEmail = userData?.user?.email ?? null;
      }

      emailSubject = effectiveNotificationStage === "waiting_referee_assignment"
        ? `[Disetujui - Menunggu Penugasan Wasit] ${event.name}`
        : `[Surat Rekomendasi Terbit] ${event.name}`;
      const applicantName = eventWithRecommendation.applicant_name || event.creator?.full_name || "Panitia";
      const verificationUrl = eventWithRecommendation.recommendation_token
        ? new URL(`/verify/${encodeURIComponent(eventWithRecommendation.recommendation_token)}`, resolveNotificationAppOrigin(req)).toString()
        : "";
      const safeVerificationUrl = escapeHtml(verificationUrl);
      emailHtml = effectiveNotificationStage === "waiting_referee_assignment" ? `
        <!DOCTYPE html>
        <html lang="id">
        <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6;">
          <main style="max-width: 600px; margin: 0 auto; padding: 24px;">
            <h1>Event Disetujui · Menunggu Penugasan Wasit</h1>
            <p>Halo <strong>${escapeHtml(applicantName)}</strong>,</p>
            <p>Pengajuan kegiatan "<strong>${escapeHtml(event.name)}</strong>" telah <strong>DISETUJUI</strong> oleh Asosiasi Futsal Provinsi (AFP) Sulawesi Selatan.</p>
            <p>Pelaksanaan: ${escapeHtml(eventDate)}<br>Lokasi: ${escapeHtml(event.location || "Lokasi belum ditentukan")}</p>
            <p><strong>Status: Menunggu Penugasan Wasit</strong></p>
            <p>Saat ini kami sedang menyiapkan penetapan perangkat wasit untuk dilampirkan pada Surat Rekomendasi Resmi. Anda tidak perlu mengajukan ulang — surat beserta tautan unduh PDF akan dikirimkan otomatis ke WhatsApp dan email ini setelah penugasan wasit selesai.</p>
            <p>Terima kasih.<br>AFP Sulawesi Selatan</p>
          </main>
        </body>
        </html>
      ` : `
        <!DOCTYPE html>
        <html lang="id">
        <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6;">
          <main style="max-width: 600px; margin: 0 auto; padding: 24px;">
            <h1>Event Telah Disetujui</h1>
            <p>Halo <strong>${escapeHtml(applicantName)}</strong>, pengajuan event <strong>${escapeHtml(event.name)}</strong> telah resmi disetujui oleh AFP Sulawesi Selatan.</p>
            <p>Nomor Surat Rekomendasi Resmi: <strong>${escapeHtml(eventWithRecommendation.recommendation_number || "Belum tersedia")}</strong></p>
            <p><a href="${safeVerificationUrl}">Unduh dan verifikasi Surat Rekomendasi PDF</a></p>
            ${verificationUrl ? `<p>Tautan verifikasi: <a href="${safeVerificationUrl}">${safeVerificationUrl}</a></p>` : ""}
            ${approvalNotes ? `<p>Catatan Admin: ${escapeHtml(approvalNotes)}</p>` : ""}
            <p>Salam,<br>Asosiasi Futsal Provinsi Sulawesi Selatan</p>
          </main>
        </body>
        </html>
      `;
    } else {
      recipientEmail = applicantEmail?.trim() || null;
      const recipientUserId = eventWithRecommendation.organizer_user_id || event.created_by;
      if (!recipientEmail && recipientUserId) {
        const { data: userData } = await supabase.auth.admin.getUserById(recipientUserId);
        recipientEmail = userData?.user?.email ?? null;
      }

      emailSubject = `[Event Ditolak] ${event.name}`;
      const applicantName = eventWithRecommendation.applicant_name || event.creator?.full_name || "Panitia";
      emailHtml = `
        <!DOCTYPE html>
        <html lang="id">
        <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6;">
          <main style="max-width: 600px; margin: 0 auto; padding: 24px;">
            <h1>Pengajuan Event Belum Disetujui</h1>
            <p>Halo <strong>${escapeHtml(applicantName)}</strong>, pengajuan event <strong>${escapeHtml(event.name)}</strong> belum dapat disetujui.</p>
            <p>Alasan: ${escapeHtml(rejectionReason || "Tidak ada alasan yang diberikan.")}</p>
            <p>Salam,<br>Asosiasi Futsal Provinsi Sulawesi Selatan</p>
          </main>
        </body>
        </html>
      `;
    }

    let emailId: string | null = null;
    let emailStatus: "sent" | "failed" | "skipped" = "skipped";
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
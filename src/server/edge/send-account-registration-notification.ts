import { createClient } from "@/server/edge-runtime";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator.ts";
import { buildAccountRegistrationNotification } from "@/lib/accountRegistration";
import { buildAdminNewAccountNotification } from "@/lib/adminNotifications";
import { resolveCaller } from "./_shared/authorization.ts";
import { dispatchAdminWhatsAppFanout } from "./_shared/admin-whatsapp-fanout";
import { resolveNotificationAppOrigin } from "./_shared/notification-origin";
import {
  getActiveWhatsAppProvider,
  sendWhatsAppTemplate,
} from "./_shared/whatsapp-template-delivery";

const TEMPLATE_NAME = "afp_sulsel_pendaftaran_akun";

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status });
}

export const handler = async (request: Request): Promise<Response> => {
  if (request.method !== "POST")
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey)
    return jsonResponse({ success: false, error: "Internal server error" }, 500);

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const caller = await resolveCaller(request, supabase);
  if (!caller) return jsonResponse({ success: false, error: "Unauthorized" }, 401);

  const userId = caller.user.id;
  const [
    { data: profile, error: profileError },
    { data: contact, error: contactError },
    { data: delivery, error: deliveryError },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, email, requested_role, registration_status, kabupaten_kota_id, created_at")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("account_registration_contacts")
      .select("whatsapp_number")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("account_registration_whatsapp_notifications")
      .select("whatsapp_status")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (profileError || contactError || deliveryError) {
    return jsonResponse({ success: false, error: "REGISTRATION_NOTIFICATION_LOOKUP_FAILED" }, 500);
  }
  if (!profile || !delivery)
    return jsonResponse({ success: false, error: "REGISTRATION_NOTIFICATION_NOT_FOUND" }, 404);
  if (profile.registration_status !== "pending") {
    return jsonResponse({ success: true, skipped: true });
  }

  let regionName = "belum ditentukan";
  if (profile.kabupaten_kota_id) {
    try {
      const { data: region } = await supabase
        .from("kabupaten_kota")
        .select("name")
        .eq("id", profile.kabupaten_kota_id)
        .maybeSingle();
      regionName = region?.name ?? regionName;
    } catch {
      regionName = "belum ditentukan";
    }
  }

  try {
    const content = buildAdminNewAccountNotification({
      fullName: profile.full_name,
      requestedRole: profile.requested_role ?? "",
      regionName,
      submittedAt: profile.created_at,
      reviewUrl: new URL("/user-approvals", resolveNotificationAppOrigin(request)).toString(),
    });
    await dispatchAdminWhatsAppFanout({
      supabase,
      notificationType: "account_registration_pending",
      entityId: userId,
      kabupatenKotaId: profile.kabupaten_kota_id,
      content,
      metaTemplateName: "afp_sulsel_admin_account_pending",
      onegateTemplateId: process.env.ONEGATE_ADMIN_ACCOUNT_PENDING_TEMPLATE_ID?.trim() || undefined,
    });
  } catch {
    console.warn("Admin account registration WhatsApp fan-out failed");
  }

  if (delivery.whatsapp_status !== "pending") return jsonResponse({ success: true, skipped: true });

  const phone = normalizeWhatsAppNumber(contact?.whatsapp_number);
  if (!phone) {
    await supabase
      .from("account_registration_whatsapp_notifications")
      .update({
        whatsapp_status: "failed",
        whatsapp_error_code: "WHATSAPP_NUMBER_INVALID",
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("whatsapp_status", "pending");
    return jsonResponse({ success: false, errorCode: "WHATSAPP_NUMBER_INVALID" });
  }

  const { data: claim, error: claimError } = await supabase
    .from("account_registration_whatsapp_notifications")
    .update({ whatsapp_status: "sending", updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("whatsapp_status", "pending")
    .select("user_id")
    .maybeSingle();
  if (claimError)
    return jsonResponse({ success: false, error: "REGISTRATION_NOTIFICATION_CLAIM_FAILED" }, 500);
  if (!claim) return jsonResponse({ success: true, skipped: true });

  let provider: "meta" | "onegate" = "meta";
  let errorCode: string | null = null;
  let messageId: string | null = null;
  try {
    provider = await getActiveWhatsAppProvider(supabase);
    const content = buildAccountRegistrationNotification({
      fullName: profile.full_name,
      email: profile.email ?? caller.user.email ?? "",
      requestedRole: profile.requested_role ?? "",
      regionName,
    });
    const result = await sendWhatsAppTemplate(provider, {
      phone,
      metaTemplateName: TEMPLATE_NAME,
      metaTemplateLanguage: "id",
      metaParameters: Object.values(content.variables).map((text) => ({ text })),
      onegateTemplateId: process.env.ONEGATE_ACCOUNT_REGISTRATION_TEMPLATE_ID?.trim() || undefined,
      onegateVariables: content.variables,
      text: content.text,
    });
    if (result.ok) messageId = result.messageId;
    else errorCode = result.errorCode;
  } catch {
    errorCode = "REGISTRATION_NOTIFICATION_DELIVERY_FAILED";
  }

  const status = messageId ? "sent" : "failed";
  const { error: finalizeError } = await supabase
    .from("account_registration_whatsapp_notifications")
    .update({
      whatsapp_status: status,
      whatsapp_provider: provider,
      whatsapp_message_id: messageId,
      whatsapp_error_code: errorCode,
      sent_at: messageId ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("whatsapp_status", "sending");

  if (finalizeError)
    return jsonResponse(
      { success: false, error: "REGISTRATION_NOTIFICATION_FINALIZE_FAILED" },
      500,
    );
  return jsonResponse({ success: Boolean(messageId), errorCode });
};

export default handler;

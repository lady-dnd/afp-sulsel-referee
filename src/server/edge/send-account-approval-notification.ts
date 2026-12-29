import { createClient } from "@/server/edge-runtime";
import { buildAccountApprovalNotification } from "@/lib/accountRegistration";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator.ts";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";
import { getActiveWhatsAppProvider, sendWhatsAppTemplate } from "./_shared/whatsapp-template-delivery";

const TEMPLATE_NAME = "afp_sulsel_account_approved";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status });
}

export const handler = async (request: Request): Promise<Response> => {
  if (request.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Internal server error" }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const caller = await resolveCaller(request, supabase);
  if (!caller) return jsonResponse({ success: false, error: "Unauthorized" }, 401);
  if (!hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])) {
    return jsonResponse({ success: false, error: "Forbidden" }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ success: false, error: "Invalid request" }, 400);
  }
  const userId =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>).userId
      : null;
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
    return jsonResponse({ success: false, error: "Invalid userId" }, 400);
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, requested_role, registration_status, approved_by, kabupaten_kota_id")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) return jsonResponse({ success: false, error: "Profile lookup failed" }, 500);
  if (!profile || profile.registration_status !== "approved") {
    return jsonResponse({ success: true, skipped: true });
  }
  if (profile.approved_by !== caller.user.id) {
    return jsonResponse({ success: false, error: "Forbidden" }, 403);
  }
  if (
    caller.roles.includes("admin_kab_kota") &&
    profile.kabupaten_kota_id !== caller.kabupatenKotaId
  ) {
    return jsonResponse({ success: false, error: "Forbidden" }, 403);
  }

  const { data: notification, error: notificationError } = await supabase
    .from("account_approval_whatsapp_notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("approved_by", caller.user.id)
    .eq("whatsapp_status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (notificationError) {
    return jsonResponse({ success: false, error: "Notification lookup failed" }, 500);
  }
  if (!notification) return jsonResponse({ success: true, skipped: true });

  const { data: contact, error: contactError } = await supabase
    .from("account_registration_contacts")
    .select("whatsapp_number")
    .eq("user_id", userId)
    .maybeSingle();
  if (contactError) return jsonResponse({ success: false, error: "Contact lookup failed" }, 500);

  const phone = normalizeWhatsAppNumber(contact?.whatsapp_number);
  if (!phone) {
    await supabase
      .from("account_approval_whatsapp_notifications")
      .update({
        whatsapp_status: "skipped",
        whatsapp_error_code: "WHATSAPP_CONTACT_MISSING",
        updated_at: new Date().toISOString(),
      })
      .eq("id", notification.id)
      .eq("whatsapp_status", "pending");
    return jsonResponse({ success: false, skipped: true, errorCode: "WHATSAPP_CONTACT_MISSING" });
  }

  const { data: claim, error: claimError } = await supabase
    .from("account_approval_whatsapp_notifications")
    .update({ whatsapp_status: "sending", updated_at: new Date().toISOString() })
    .eq("id", notification.id)
    .eq("whatsapp_status", "pending")
    .select("id")
    .maybeSingle();
  if (claimError) {
    return jsonResponse({ success: false, error: "Notification claim failed" }, 500);
  }
  if (!claim) return jsonResponse({ success: true, skipped: true });

  let messageId: string | null = null;
  let requestId: string | null = null;
  let errorCode: string | null = null;
  let whatsappProvider: string | null = null;
  try {
    const regionResult = profile.kabupaten_kota_id
      ? await supabase
          .from("kabupaten_kota")
          .select("name")
          .eq("id", profile.kabupaten_kota_id)
          .maybeSingle()
      : { data: null, error: null };
    if (regionResult.error) throw new Error("REGISTRATION_REGION_LOOKUP_FAILED");

    const content = buildAccountApprovalNotification({
      fullName: profile.full_name,
      email: "",
      requestedRole: profile.requested_role ?? "",
      regionName: regionResult.data?.name ?? "belum ditentukan",
    });
    const provider = await getActiveWhatsAppProvider(supabase);
    const result = await sendWhatsAppTemplate(provider, {
      phone,
      metaTemplateName: TEMPLATE_NAME,
      metaTemplateLanguage: "id",
      metaParameters: Object.values(content.variables).map((text) => ({ text })),
      onegateTemplateId: process.env.ONEGATE_ACCOUNT_APPROVAL_TEMPLATE_ID?.trim() || undefined,
      onegateVariables: content.variables,
      text: content.text,
    });
    whatsappProvider = result.provider;
    if (result.ok) {
      messageId = result.messageId;
      requestId = result.requestId;
    } else {
      errorCode = result.errorCode;
    }
  } catch {
    errorCode = "ACCOUNT_APPROVAL_NOTIFICATION_FAILED";
  }

  const { error: finalizeError } = await supabase
    .from("account_approval_whatsapp_notifications")
    .update({
      whatsapp_status: messageId ? "sent" : "failed",
      whatsapp_provider: whatsappProvider,
      whatsapp_message_id: messageId,
      whatsapp_request_id: requestId,
      whatsapp_error_code: errorCode,
      sent_at: messageId ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", notification.id)
    .eq("whatsapp_status", "sending");
  if (finalizeError) {
    return jsonResponse({ success: false, error: "Notification finalize failed" }, 500);
  }

  return jsonResponse({ success: Boolean(messageId), errorCode });
};

export default handler;

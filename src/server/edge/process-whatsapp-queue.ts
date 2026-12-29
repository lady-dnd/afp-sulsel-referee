import { createClient, Deno } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";
import { sendWhatsAppTemplate } from "./_shared/whatsapp-template-delivery";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ success: false, error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return Response.json({ success: false, error: "Internal server error" }, { status: 500, headers: corsHeaders });

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const caller = await resolveCaller(req, supabase);
  if (!caller) return Response.json({ success: false, error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  if (!hasAnyRole(caller, ["super_admin"])) return Response.json({ success: false, error: "Forbidden" }, { status: 403, headers: corsHeaders });

  const { data: device } = await supabase
    .from("whatsapp_device_settings")
    .select("id, connection_status")
    .eq("is_active", true)
    .maybeSingle();

  if (!device || device.connection_status !== "CONNECTED") {
    return Response.json({ success: true, processed: 0, preserved: true, device_status: device?.connection_status ?? "UNKNOWN" }, { status: 200, headers: corsHeaders });
  }

  const now = new Date();
  const { data: queue, error } = await supabase
    .from("whatsapp_notification_queue")
    .select("id, recipient_phone, notification_type, priority, payload, idempotency_key, attempts, max_attempts, expires_at")
    .in("status", ["pending", "failed"])
    .lte("next_attempt_at", now.toISOString())
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(25);
  if (error) return Response.json({ success: false, error: "QUEUE_READ_FAILED" }, { status: 500, headers: corsHeaders });

  let processed = 0;
  let sent = 0;
  let failed = 0;
  for (const item of queue ?? []) {
    if (item.notification_type === "otp") continue;
    if (item.attempts >= item.max_attempts) continue;
    if (item.expires_at && new Date(item.expires_at).getTime() <= now.getTime()) {
      await supabase.from("whatsapp_notification_queue").update({ status: "expired", completed_at: now.toISOString() }).eq("id", item.id);
      continue;
    }

    const claim = await supabase
      .from("whatsapp_notification_queue")
      .update({ status: "processing", claimed_at: now.toISOString(), claimed_by: caller.user.id })
      .eq("id", item.id)
      .in("status", ["pending", "failed"])
      .select("id")
      .maybeSingle();
    if (!claim.data) continue;

    const text = typeof item.payload?.text === "string" && item.payload.text.trim()
      ? item.payload.text.trim()
      : "Notifikasi resmi AFP Sulsel";
    const result = await sendWhatsAppTemplate("onegate", {
      phone: item.recipient_phone,
      metaTemplateName: "afp_sulsel_notification",
      metaTemplateLanguage: "id",
      metaParameters: [{ text }],
      onegateTemplateId: typeof item.payload?.template_id === "string" ? item.payload.template_id : undefined,
      onegateVariables: item.payload?.variables && typeof item.payload.variables === "object" ? item.payload.variables as Record<string, string> : undefined,
      text,
    });

    processed += 1;
    if (result.ok) {
      sent += 1;
      await supabase.from("whatsapp_notification_queue").update({
        status: "completed",
        completed_at: new Date().toISOString(),
        claimed_at: null,
        claimed_by: null,
      }).eq("id", item.id);

      await supabase.from("whatsapp_notification_logs").insert({
        device_id: device.id,
        recipient_id: item.payload?.recipient_user_id ?? null,
        recipient_phone_masked: item.recipient_phone ? `${item.recipient_phone.slice(0, 5)}***${item.recipient_phone.slice(-3)}` : null,
        provider_message_id: result.messageId,
        provider_request_id: result.requestId,
        idempotency_key: item.idempotency_key,
        status: "sent",
        provider_status: "sent",
        sent_at: new Date().toISOString(),
        request_payload_redacted: { notification_type: item.notification_type },
      });
    } else {
      failed += 1;
      const attempts = item.attempts + 1;
      const exhausted = attempts >= item.max_attempts;
      const delaySeconds = Math.min(3600, 30 * (2 ** attempts));
      await supabase.from("whatsapp_notification_queue").update({
        status: exhausted ? "failed" : "failed",
        attempts,
        next_attempt_at: exhausted ? now.toISOString() : new Date(now.getTime() + delaySeconds * 1000).toISOString(),
        last_error: result.errorCode,
        claimed_at: null,
        claimed_by: null,
      }).eq("id", item.id);

      await supabase.from("whatsapp_notification_logs").insert({
        device_id: device.id,
        recipient_id: item.payload?.recipient_user_id ?? null,
        recipient_phone_masked: item.recipient_phone ? `${item.recipient_phone.slice(0, 5)}***${item.recipient_phone.slice(-3)}` : null,
        idempotency_key: item.idempotency_key,
        status: exhausted ? "failed" : "pending",
        provider_status: "failed",
        error_code: result.errorCode,
        request_payload_redacted: { notification_type: item.notification_type, exhausted },
      });
    }
  }

  return Response.json({ success: true, processed, sent, failed }, { status: 200, headers: corsHeaders });
};

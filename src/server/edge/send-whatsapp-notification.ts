import { createClient, Deno } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };

function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const input = value.trim();
  const digits = input.startsWith("+62") ? `62${input.slice(3)}` : input.startsWith("08") ? `62${input.slice(1)}` : input.startsWith("62") ? input : input;
  return /^62\d{9,13}$/.test(digits) ? digits : null;
}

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

  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ success: false, error: "Invalid request" }, { status: 400, headers: corsHeaders }); }
  const record = body as Record<string, unknown>;
  const phone = normalizePhone(record.to);
  const text = typeof record.text === "string" ? record.text.trim().slice(0, 4096) : "";
  if (!phone || !text) return Response.json({ success: false, error: "Invalid recipient or text" }, { status: 400, headers: corsHeaders });

  const idempotencyKey = typeof record.idempotency_key === "string" && record.idempotency_key.trim()
    ? record.idempotency_key.trim().slice(0, 200)
    : `manual:${caller.user.id}:${await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${phone}:${text}`)).then((d) => Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join(""))}`;

  const { data: existing } = await supabase.from("whatsapp_notification_queue").select("id,status").eq("idempotency_key", idempotencyKey).maybeSingle();
  if (existing) return Response.json({ success: true, duplicate: true, queue_id: existing.id, status: existing.status }, { status: 200, headers: corsHeaders });

  const { data: device } = await supabase.from("whatsapp_device_settings").select("id").eq("is_active", true).maybeSingle();
  const notificationType = typeof record.notification_type === "string" && ["referee_assignment", "match_schedule", "match_schedule_update", "announcement", "course", "cpd", "system"].includes(record.notification_type)
    ? record.notification_type
    : "system";
  const priority = typeof record.priority === "number" ? Math.max(1, Math.min(100, Math.round(record.priority))) : 50;

  const { data: queue, error } = await supabase.from("whatsapp_notification_queue").insert({
    device_id: device?.id ?? null,
    recipient_phone: phone,
    notification_type: notificationType,
    priority,
    payload: { text, recipient_user_id: typeof record.recipient_user_id === "string" ? record.recipient_user_id : null },
    idempotency_key: idempotencyKey,
    status: "pending",
    attempts: 0,
    max_attempts: 5,
    next_attempt_at: new Date().toISOString(),
    expires_at: typeof record.expires_at === "string" ? record.expires_at : null,
    created_by: caller.user.id,
  }).select("id,status").single();
  if (error) return Response.json({ success: false, error: "QUEUE_INSERT_FAILED" }, { status: 500, headers: corsHeaders });

  await supabase.from("whatsapp_audit_logs").insert({
    actor_id: caller.user.id,
    action: "WHATSAPP_NOTIFICATION_ENQUEUED",
    entity_type: "whatsapp_notification_queue",
    entity_id: queue.id,
    metadata: { notification_type: notificationType, priority, phone_masked: `${phone.slice(0, 5)}***${phone.slice(-3)}` },
  });

  return Response.json({ success: true, duplicate: false, queue_id: queue.id, status: queue.status }, { status: 200, headers: corsHeaders });
};

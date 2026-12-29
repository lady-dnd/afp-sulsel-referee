import { createClient, Deno } from "@/server/edge-runtime";
import { resolveCaller } from "./_shared/authorization";
import { sendWhatsAppTemplate } from "./_shared/whatsapp-template-delivery";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const input = value.trim();
  const digits = input.startsWith("+62") ? `62${input.slice(3)}` : input.startsWith("08") ? `62${input.slice(1)}` : input.startsWith("62") ? input : input;
  return /^62\d{9,13}$/.test(digits) ? digits : null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomOtp(): string {
  const bytes = crypto.getRandomValues(new Uint32Array(1));
  return String(bytes[0] % 1_000_000).padStart(6, "0");
}

export { normalizePhone, sha256Hex, hmacHex, randomOtp };

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ success: false, error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const secret = Deno.env.get("OTP_HASH_SECRET")?.trim();
  if (!secret) return Response.json({ success: false, error: "OTP_HASH_SECRET belum dikonfigurasi" }, { status: 500, headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return Response.json({ success: false, error: "Internal server error" }, { status: 500, headers: corsHeaders });

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const caller = await resolveCaller(req, supabase);
  if (!caller) return Response.json({ success: false, error: "Unauthorized" }, { status: 401, headers: corsHeaders });

  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ success: false, error: "Invalid request" }, { status: 400, headers: corsHeaders }); }
  const phone = normalizePhone(body && typeof body === "object" ? (body as Record<string, unknown>).phone : null);
  if (!phone) return Response.json({ success: false, error: "Nomor WhatsApp tidak valid" }, { status: 400, headers: corsHeaders });

  const purpose = body && typeof body === "object" && typeof (body as Record<string, unknown>).purpose === "string"
    ? (body as Record<string, unknown>).purpose as string
    : "profile_verification";

  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("whatsapp_otp_challenges")
    .select("id", { count: "exact", head: true })
    .eq("user_id", caller.user.id)
    .gte("created_at", since);
  if ((count ?? 0) >= 3) return Response.json({ success: false, error: "RATE_LIMITED" }, { status: 429, headers: corsHeaders });

  await supabase
    .from("whatsapp_otp_challenges")
    .update({ status: "invalidated", invalidated_at: new Date().toISOString() })
    .eq("user_id", caller.user.id)
    .eq("status", "active");

  const otp = randomOtp();
  const phoneHash = await sha256Hex(phone);
  const otpHash = await hmacHex(secret, `${caller.user.id}:${phone}:${otp}`);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  const { data: challenge, error } = await supabase
    .from("whatsapp_otp_challenges")
    .insert({
      user_id: caller.user.id,
      phone,
      phone_hash: phoneHash,
      otp_hash: otpHash,
      purpose,
      status: "active",
      attempts: 0,
      max_attempts: 5,
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (error || !challenge) return Response.json({ success: false, error: "OTP_STORE_FAILED" }, { status: 500, headers: corsHeaders });

  const idempotencyKey = `otp:${challenge.id}:${phoneHash}`;
  const delivery = await sendWhatsAppTemplate("onegate", {
    phone,
    metaTemplateName: "otp_verification",
    metaTemplateLanguage: "id",
    metaParameters: [{ text: otp }],
    onegateTemplateId: undefined,
    onegateVariables: { otp },
    text: `Kode verifikasi AFP Sulsel Anda adalah ${otp}. Berlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`,
  });
  await supabase.from("whatsapp_notification_queue").insert({
    recipient_id: caller.user.id,
    recipient_phone: phone,
    notification_type: "otp",
    priority: 1,
    payload: { challenge_id: challenge.id, purpose, delivery_requested: true },
    idempotency_key: idempotencyKey,
    status: delivery.ok ? "completed" : "failed",
    attempts: delivery.ok ? 1 : 1,
    max_attempts: 3,
    next_attempt_at: new Date().toISOString(),
    expires_at: expiresAt,
    completed_at: delivery.ok ? new Date().toISOString() : null,
    last_error: delivery.ok ? null : delivery.errorCode,
    created_by: caller.user.id,
  });

  await supabase.from("whatsapp_audit_logs").insert({
    actor_id: caller.user.id,
    action: "WHATSAPP_OTP_REQUESTED",
    entity_type: "whatsapp_otp_challenges",
    entity_id: challenge.id,
    metadata: { purpose, phone_masked: `${phone.slice(0, 5)}***${phone.slice(-3)}` },
  });

  return Response.json({ success: true, challenge_id: challenge.id, expires_at: expiresAt, attempts_remaining: 5 }, { status: 200, headers: corsHeaders });
};

import { createClient, Deno } from "@/server/edge-runtime";
import { resolveCaller } from "./_shared/authorization";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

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
  const record = body as Record<string, unknown>;
  const challengeId = typeof record.challenge_id === "string" ? record.challenge_id : "";
  const otp = typeof record.otp === "string" ? record.otp.trim() : "";
  if (!/^\d{6}$/.test(otp) || !challengeId) return Response.json({ success: false, error: "OTP_INVALID_FORMAT" }, { status: 400, headers: corsHeaders });

  const { data: challenge, error } = await supabase
    .from("whatsapp_otp_challenges")
    .select("id,user_id,phone,otp_hash,attempts,max_attempts,status,expires_at,purpose")
    .eq("id", challengeId)
    .eq("user_id", caller.user.id)
    .maybeSingle();
  if (error || !challenge) return Response.json({ success: false, error: "OTP_NOT_FOUND" }, { status: 404, headers: corsHeaders });
  if (challenge.status !== "active") return Response.json({ success: false, error: "OTP_NOT_ACTIVE" }, { status: 409, headers: corsHeaders });
  if (new Date(challenge.expires_at).getTime() <= Date.now()) {
    await supabase.from("whatsapp_otp_challenges").update({ status: "expired" }).eq("id", challenge.id);
    return Response.json({ success: false, error: "OTP_EXPIRED" }, { status: 410, headers: corsHeaders });
  }

  const attempts = challenge.attempts + 1;
  const candidateHash = await hmacHex(secret, `${caller.user.id}:${challenge.phone}:${otp}`);
  if (candidateHash !== challenge.otp_hash) {
    const locked = attempts >= challenge.max_attempts;
    await supabase.from("whatsapp_otp_challenges").update({ attempts, status: locked ? "locked" : "active" }).eq("id", challenge.id);
    return Response.json({ success: false, error: locked ? "OTP_LOCKED" : "OTP_INCORRECT", attempts_remaining: Math.max(0, challenge.max_attempts - attempts) }, { status: locked ? 423 : 400, headers: corsHeaders });
  }

  const verifiedAt = new Date().toISOString();
  await supabase.from("whatsapp_otp_challenges").update({ status: "verified", attempts, verified_at: verifiedAt }).eq("id", challenge.id);
  const phoneHash = await sha256Hex(challenge.phone);
  await supabase.from("whatsapp_notification_recipients").upsert({
    recipient_user_id: caller.user.id,
    recipient_phone: challenge.phone,
    recipient_phone_hash: phoneHash,
    consent_status: "granted",
    consented_at: verifiedAt,
  }, { onConflict: "recipient_user_id,recipient_phone_hash", ignoreDuplicates: false });
  await supabase.from("whatsapp_audit_logs").insert({
    actor_id: caller.user.id,
    action: "WHATSAPP_OTP_VERIFIED",
    entity_type: "whatsapp_otp_challenges",
    entity_id: challenge.id,
    metadata: { purpose: challenge.purpose, success: true },
  });

  return Response.json({ success: true, verified: true, verified_at: verifiedAt }, { status: 200, headers: corsHeaders });
};

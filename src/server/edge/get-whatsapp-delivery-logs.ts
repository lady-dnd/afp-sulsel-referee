import { createClient, Deno } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (!["GET", "POST"].includes(req.method)) return Response.json({ success: false, error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return Response.json({ success: false, error: "Internal server error" }, { status: 500, headers: corsHeaders });
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const caller = await resolveCaller(req, supabase);
  if (!caller) return Response.json({ success: false, error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  if (!hasAnyRole(caller, ["super_admin"])) return Response.json({ success: false, error: "Forbidden" }, { status: 403, headers: corsHeaders });

  const url = new URL(req.url);
  const status = url.searchParams.get("status")?.trim();
  let query = supabase
    .from("whatsapp_notification_logs")
    .select("id, recipient_phone_masked, provider_message_id, provider_request_id, idempotency_key, status, provider_status, error_code, sent_at, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) return Response.json({ success: false, error: "DELIVERY_LOG_READ_FAILED" }, { status: 500, headers: corsHeaders });

  return Response.json({ success: true, logs: data ?? [] }, { status: 200, headers: corsHeaders });
};

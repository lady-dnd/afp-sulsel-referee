import { createClient, Deno } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (!["GET", "POST"].includes(req.method)) return Response.json({ success: false, error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return Response.json({ success: false, error: "Internal server error" }, { status: 500, headers: corsHeaders });

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const caller = await resolveCaller(req, supabase);
  if (!caller) return Response.json({ success: false, error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  if (!hasAnyRole(caller, ["super_admin"])) {
    return Response.json({ success: false, error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }

  const { data: device, error: deviceError } = await supabase
    .from("whatsapp_device_settings")
    .select("id, device_name, organization_phone, is_active, connection_status, paired_at, last_connected_at, last_health_check_at, created_at, updated_at")
    .eq("is_active", true)
    .maybeSingle();
  if (deviceError) return Response.json({ success: false, error: "WHATSAPP_DEVICE_READ_FAILED" }, { status: 500, headers: corsHeaders });

  const { data: history, error: historyError } = device?.id
    ? await supabase
        .from("whatsapp_device_health_logs")
        .select("id, previous_status, connection_status, http_status, latency_ms, error_code, checked_at")
        .eq("device_id", device.id)
        .order("checked_at", { ascending: false })
        .limit(100)
    : { data: [], error: null };
  if (historyError) return Response.json({ success: false, error: "WHATSAPP_HEALTH_READ_FAILED" }, { status: 500, headers: corsHeaders });

  const records = history ?? [];
  const connectedChecks = records.filter((item) => item.connection_status === "CONNECTED").length;
  const uptimePercent = records.length ? Math.round((connectedChecks / records.length) * 1000) / 10 : 0;

  return Response.json({
    success: true,
    device,
    history: records,
    uptime_percent: uptimePercent,
  }, { status: 200, headers: corsHeaders });
};

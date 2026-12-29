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

  const [{ data: queue, error: queueError }, { data: templates, error: templateError }] = await Promise.all([
    supabase.from("whatsapp_notification_queue").select("id,notification_type,status,priority,attempts,max_attempts,next_attempt_at,last_error,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("whatsapp_notification_templates").select("id,template_key,name,provider_template_id,is_active,required_variables,updated_at").order("template_key"),
  ]);
  if (queueError || templateError) return Response.json({ success: false, error: "OWMC_DATA_READ_FAILED" }, { status: 500, headers: corsHeaders });

  return Response.json({ success: true, queue: queue ?? [], templates: templates ?? [] }, { status: 200, headers: corsHeaders });
};

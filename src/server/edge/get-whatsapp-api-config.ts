import { createClient, Deno } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "GET") return Response.json({ success: false, error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return Response.json({ success: false, error: "Internal server error" }, { status: 500, headers: corsHeaders });

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const caller = await resolveCaller(req, supabase);
  if (!caller) return Response.json({ success: false, error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  if (!hasAnyRole(caller, ["super_admin"])) {
    return Response.json({ success: false, error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }

  const { data, error } = await supabase
    .from("private_whatsapp_settings")
    .select("provider,api_base_url,sender_number,enabled,api_key_ciphertext")
    .limit(1)
    .maybeSingle();
  if (error) return Response.json({ success: false, error: "CONFIG_READ_FAILED" }, { status: 500, headers: corsHeaders });

  const envKeyConfigured = Boolean(Deno.env.get("ONEGATE_API_KEY")?.trim());
  const encryptedKeyConfigured = Boolean(data?.api_key_ciphertext?.trim());
  return Response.json({
    success: true,
    configured: envKeyConfigured || encryptedKeyConfigured,
    credential_type: envKeyConfigured ? "supabase_secret" : encryptedKeyConfigured ? "encrypted_database" : "none",
    provider: data?.provider ?? "onegate",
    api_base_url: data?.api_base_url?.trim() || Deno.env.get("ONEGATE_API_URL")?.trim() || Deno.env.get("ONEGATE_API_BASE_URL")?.trim() || "https://api.onegate.id/onegate/v1",
    sender_number: data?.sender_number ?? "",
    enabled: data?.enabled ?? false,
  }, { status: 200, headers: corsHeaders });
};

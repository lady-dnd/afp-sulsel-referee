import { Deno, createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return Response.json({ error: "Server configuration error" }, { status: 500, headers: corsHeaders });

  const supabase = createClient(url, serviceKey);
  const caller = await resolveCaller(req, supabase);
  if (!caller) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  if (!hasAnyRole(caller, ["wasit"])) return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });

  const { data, error } = await supabase
    .from("profiles")
    .select("bank_name, bank_account_number, bank_account_holder")
    .eq("id", caller.user.id)
    .maybeSingle();
  if (error) return Response.json({ error: "Gagal membaca rekening" }, { status: 500, headers: corsHeaders });

  return Response.json(data ?? {
    bank_name: null,
    bank_account_number: null,
    bank_account_holder: null,
  }, { headers: corsHeaders });
}
// @ts-nocheck -- ported from the original project's Deno server functions.
import { Deno, createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json({ error: "Server configuration error" }, { status: 500, headers: corsHeaders });
  }

  const client = createClient(supabaseUrl, serviceRoleKey);
  const caller = await resolveCaller(req, client);
  if (!caller || !hasAnyRole(caller, ["admin_provinsi"])) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }

  return Response.json(
    { success: true, disabled: true, message: "Lisensi wasit berlaku permanen; reminder expiry dihentikan." },
    { status: 200, headers: corsHeaders },
  );
}

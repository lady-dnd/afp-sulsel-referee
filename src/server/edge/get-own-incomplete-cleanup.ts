import { Deno, createClient } from "@/server/edge-runtime";
import { resolveCaller } from "./_shared/authorization";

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

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", caller.user.id)
    .maybeSingle();
  if (error) return Response.json({ error: "Could not read cleanup status" }, { status: 500, headers: corsHeaders });

  const profile = data as typeof data & {
    is_profile_complete?: boolean | null;
    registration_status?: string | null;
    incomplete_cleanup_after?: string | null;
    incomplete_cleanup_status?: string | null;
  };
  return Response.json({
    isProfileComplete: profile?.is_profile_complete === true,
    registrationStatus: profile?.registration_status ?? null,
    cleanupAfter: profile?.incomplete_cleanup_after ?? null,
    cleanupStatus: profile?.incomplete_cleanup_status ?? null,
  }, { headers: corsHeaders });
}
import { createClient, Deno } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ProfileRow = {
  id: string;
  full_name: string;
  kabupaten_kota_id: string | null;
  requested_role: string | null;
  created_at: string;
  incomplete_warned_at: string | null;
  incomplete_cleanup_after: string | null;
  incomplete_cleanup_status: string | null;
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
  if (!hasAnyRole(caller, ["super_admin", "admin_provinsi", "admin_kab_kota"])) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }

  let query = supabase
    .from("profiles")
    .select("id,full_name,kabupaten_kota_id,requested_role,created_at,incomplete_warned_at,incomplete_cleanup_after,incomplete_cleanup_status")
    .eq("is_profile_complete", false)
    .in("registration_status", ["pending", "approved"]);

  if (!caller.roles.includes("super_admin") && !caller.roles.includes("admin_provinsi")) {
    if (!caller.kabupatenKotaId) {
      return Response.json({ error: "Admin region is not configured" }, { status: 403, headers: corsHeaders });
    }
    query = query.eq("kabupaten_kota_id", caller.kabupatenKotaId);
  }

  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) {
    console.error("Incomplete profiles lookup failed:", error.message);
    return Response.json({ error: "Failed to load incomplete profiles" }, { status: 500, headers: corsHeaders });
  }

  const profiles = (data ?? []) as ProfileRow[];
  const regionIds = [...new Set(profiles.flatMap((profile) => profile.kabupaten_kota_id ? [profile.kabupaten_kota_id] : []))];
  const regionNames = new Map<string, string>();
  if (regionIds.length > 0) {
    const { data: regions, error: regionError } = await supabase
      .from("kabupaten_kota")
      .select("id,name")
      .in("id", regionIds);
    if (regionError) {
      console.error("Incomplete profiles region lookup failed:", regionError.message);
      return Response.json({ error: "Failed to load incomplete profiles" }, { status: 500, headers: corsHeaders });
    }
    for (const region of regions ?? []) regionNames.set(region.id, region.name);
  }

  return Response.json({
    profiles: profiles.map((profile) => ({
      ...profile,
      email: "",
      kabupaten_kota_name: profile.kabupaten_kota_id ? regionNames.get(profile.kabupaten_kota_id) ?? null : null,
    })),
  }, { headers: corsHeaders });
}
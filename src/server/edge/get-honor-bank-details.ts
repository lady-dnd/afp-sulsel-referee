import { Deno, createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
  if (!hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400, headers: corsHeaders });
  }
  const honorIds = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>).honor_ids
    : null;
  if (!Array.isArray(honorIds) || honorIds.length > 500 || !honorIds.every((id) => typeof id === "string" && UUID_PATTERN.test(id))) {
    return Response.json({ error: "Invalid honor_ids" }, { status: 400, headers: corsHeaders });
  }
  if (honorIds.length === 0) return Response.json({ accounts: {} }, { headers: corsHeaders });

  const { data: honors, error: honorsError } = await supabase
    .from("honors")
    .select("id, referee_id, events!event_id(kabupaten_kota_id)")
    .in("id", honorIds)
    .is("deleted_at", null);
  if (honorsError) return Response.json({ error: "Gagal membaca data honor" }, { status: 500, headers: corsHeaders });

  const allowedHonors = (honors ?? []).filter((honor: any) => {
    if (caller.roles.includes("admin_provinsi")) return true;
    return Boolean(caller.kabupatenKotaId && honor.events?.kabupaten_kota_id === caller.kabupatenKotaId);
  });
  const refereeIds = [...new Set(allowedHonors.map((honor: any) => honor.referee_id))];
  if (refereeIds.length === 0) return Response.json({ accounts: {} }, { headers: corsHeaders });

  const { data: profiles, error: profileError } = await supabase
    .from("profiles")
    .select("id, bank_name, bank_account_number, bank_account_holder")
    .in("id", refereeIds);
  if (profileError) return Response.json({ error: "Gagal membaca data rekening" }, { status: 500, headers: corsHeaders });

  const profileById = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]));
  const accounts = Object.fromEntries(allowedHonors.map((honor: any) => {
    const profile = profileById.get(honor.referee_id) as Record<string, unknown> | undefined;
    return [honor.id, {
      bank_name: profile?.bank_name ?? null,
      bank_account_number: profile?.bank_account_number ?? null,
      bank_account_holder: profile?.bank_account_holder ?? null,
    }];
  }));

  return Response.json({ accounts }, { headers: corsHeaders });
}
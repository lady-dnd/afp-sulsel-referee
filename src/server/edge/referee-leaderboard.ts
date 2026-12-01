import { Deno, createClient } from "@/server/edge-runtime";
import { getBearerToken, hasAnyRole, resolveCaller } from "./_shared/authorization";

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return Response.json({ error: "Server configuration error" }, { status: 500 });
  }

  const token = getBearerToken(req);
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const adminClient = createClient(supabaseUrl, serviceKey);
  const caller = await resolveCaller(req, adminClient);
  if (!caller) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAnyRole(caller, ["admin_provinsi", "evaluator"])) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const body = payload as { region_id?: unknown; license_level?: unknown };
  const regionId = typeof body.region_id === "string" ? body.region_id : null;
  const licenseLevel = typeof body.license_level === "string" ? body.license_level : null;
  if (
    regionId &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(regionId)
  ) {
    return Response.json({ error: "Invalid region filter" }, { status: 400 });
  }
  if (licenseLevel && !["level_1", "level_2", "level_3"].includes(licenseLevel)) {
    return Response.json({ error: "Invalid license filter" }, { status: 400 });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await userClient.rpc(
    "get_referee_leaderboard" as never,
    {
      p_region_id: regionId,
      p_license_level: licenseLevel,
    } as never,
  );
  if (error) {
    console.error("Referee leaderboard RPC failed:", error.message);
    return Response.json({ error: "Gagal memuat peringkat kinerja wasit" }, { status: 500 });
  }
  return Response.json(data ?? []);
}

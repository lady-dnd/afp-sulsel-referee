import { Deno, createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";
import { dispatchHonorStatusNotifications } from "./_shared/honor-status-notifications";
import { canDisburseHonor } from "@/lib/honorWorkflow";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return response({ error: "Server configuration error" }, 500);

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const caller = await resolveCaller(req, supabase);
  if (!caller) return response({ error: "Unauthorized" }, 401);
  if (!hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])) {
    return response({ error: "Forbidden" }, 403);
  }

  let input: Record<string, unknown>;
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid body");
    input = body as Record<string, unknown>;
  } catch {
    return response({ error: "Invalid request body" }, 400);
  }

  const honorId = typeof input.honorId === "string" ? input.honorId.trim() : "";
  const nextStatus = input.status;
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  if (!UUID_PATTERN.test(honorId) || (nextStatus !== "verified" && nextStatus !== "rejected")) {
    return response({ error: "Invalid honor or status" }, 400);
  }
  if (notes.length > 500) return response({ error: "Catatan maksimal 500 karakter" }, 400);

  const { data: honor, error: honorError } = await supabase
    .from("honors")
    .select("id, referee_id, event_id, status, events!event_id(kabupaten_kota_id)")
    .eq("id", honorId)
    .is("deleted_at", null)
    .maybeSingle();
  if (honorError) return response({ error: "Gagal membaca data honor" }, 500);
  if (!honor) return response({ error: "Honor tidak ditemukan" }, 404);

  const event = Array.isArray(honor.events) ? honor.events[0] : honor.events;
  const callerRole = caller.roles.includes("admin_provinsi") ? "admin_provinsi" : "admin_kab_kota";
  if (!canDisburseHonor(callerRole, caller.kabupatenKotaId, event?.kabupaten_kota_id)) {
    return response({ error: "Honor berada di luar wilayah admin" }, 403);
  }

  if (honor.status === nextStatus) {
    try {
      const notifications = await dispatchHonorStatusNotifications(supabase, honorId);
      return response({ success: true, honor_id: honorId, idempotent: true, notifications });
    } catch {
      return response({ success: true, honor_id: honorId, idempotent: true, notifications_pending: true });
    }
  }
  if (honor.status !== "submitted") {
    return response({ error: "Honor harus berstatus submitted sebelum diproses" }, 409);
  }

  const { data: updatedHonor, error: updateError } = await supabase
    .from("honors")
    .update({
      status: nextStatus,
      verified_by: caller.user.id,
      verified_at: new Date().toISOString(),
      verification_notes: notes || null,
    })
    .eq("id", honorId)
    .eq("status", "submitted")
    .select("id, status")
    .maybeSingle();
  if (updateError) return response({ error: "Gagal memperbarui status honor" }, 500);
  if (!updatedHonor) return response({ error: "Status honor berubah. Muat ulang sebelum mencoba lagi." }, 409);

  let notifications;
  try {
    notifications = await dispatchHonorStatusNotifications(supabase, honorId);
  } catch {
    notifications = { pending: true };
  }

  return response({ success: true, honor_id: updatedHonor.id, status: updatedHonor.status, notifications });
}
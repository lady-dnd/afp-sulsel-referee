import { Deno, createClient, type SupabaseClient } from "@/server/edge-runtime";
import { resolveCaller } from "./_shared/authorization";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface MatchForFinalization {
  id: string;
  event_id: string;
  status: string;
  status_code: string;
  referee_1_id: string | null;
}

function response(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return response({ error: "Server configuration error" }, 500);

  const supabase = createClient(url, serviceKey) as SupabaseClient;
  const caller = await resolveCaller(req, supabase);
  if (!caller) return response({ error: "Unauthorized" }, 401);

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return response({ error: "Invalid request body" }, 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return response({ error: "Invalid request body" }, 400);
  }

  const body = payload as Record<string, unknown>;
  const matchId = typeof body.matchId === "string" ? body.matchId.trim() : "";
  const notes = typeof body.notes === "string" ? body.notes.trim() : null;
  if (!UUID_PATTERN.test(matchId)) return response({ error: "Invalid matchId" }, 400);
  if (notes !== null && notes.length > 2000) {
    return response({ error: "Catatan maksimal 2000 karakter" }, 400);
  }

  const { data: matchData, error: matchError } = await supabase
    .from("event_matches")
    .select("id, event_id, status, status_code, referee_1_id")
    .eq("id", matchId)
    .maybeSingle();
  if (matchError) return response({ error: "Gagal membaca pertandingan" }, 500);
  if (!matchData) return response({ error: "Pertandingan tidak ditemukan" }, 404);

  const match = matchData as MatchForFinalization;
  const isLeadReferee = caller.roles.includes("wasit") && match.referee_1_id === caller.user.id;
  const isProvincialAdmin = caller.roles.includes("admin_provinsi");
  let isRegionalAdmin = false;

  if (!isProvincialAdmin && caller.roles.includes("admin_kab_kota") && caller.kabupatenKotaId) {
    const { data: event, error: eventError } = await supabase
      .from("events")
      .select("kabupaten_kota_id")
      .eq("id", match.event_id)
      .maybeSingle();
    if (eventError) return response({ error: "Gagal memvalidasi wilayah event" }, 500);
    isRegionalAdmin = Boolean(event?.kabupaten_kota_id === caller.kabupatenKotaId);
  }

  if (!isLeadReferee && !isProvincialAdmin && !isRegionalAdmin) {
    return response({ error: "Hanya Wasit 1 atau admin wilayah yang dapat memfinalisasi" }, 403);
  }
  if (match.status === "completed" || match.status_code === "completed") {
    return response({ error: "Pertandingan sudah difinalisasi" }, 409);
  }

  const { data: finalized, error: finalizeError } = await supabase.rpc(
    "finalize_digital_match_sheet",
    {
      _match_id: matchId,
      _actor_id: caller.user.id,
      _notes: notes || null,
    },
  );
  if (finalizeError) {
    if (finalizeError.message.includes("MATCH_NOT_IN_PROGRESS")) {
      return response({ error: "Pertandingan harus sedang berlangsung sebelum difinalisasi" }, 409);
    }
    if (finalizeError.message.includes("MATCH_SHEET_FINALIZED")) {
      return response({ error: "Lembar pertandingan sudah terkunci" }, 409);
    }
    if (finalizeError.message.includes("KNOCKOUT_MATCH_REQUIRES_WINNER")) {
      return response({ error: "Skor babak gugur harus menentukan pemenang sebelum difinalisasi" }, 409);
    }
    console.error("Match-sheet finalization failed:", finalizeError.message);
    return response({ error: "Gagal memfinalisasi pertandingan" }, 500);
  }

  return response({ success: true, match: finalized });
}

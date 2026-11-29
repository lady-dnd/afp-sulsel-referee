import { Deno, createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";
import { dispatchHonorStatusNotifications } from "./_shared/honor-status-notifications";
import {
  accountHolderMatchesReferee,
  canDisburseHonor,
  isBankAccountComplete,
  isValidHonorTransition,
} from "@/lib/honorWorkflow";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROOF_PATH_PATTERN = /^[0-9a-f-]{36}\/[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/i;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return jsonResponse({ error: "Server configuration error" }, 500);

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const caller = await resolveCaller(req, supabase);
  if (!caller) return jsonResponse({ error: "Unauthorized" }, 401);
  if (!hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])) {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid request body" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid request body" }, 400);
  }

  const input = body as Record<string, unknown>;
  const honorIdValue = input.honorId ?? input.honor_id;
  const transferReferenceValue = input.transferReference ?? input.transfer_reference ?? input.payment_reference;
  const transferProofValue = input.transferProofUrl ?? input.transfer_proof_url;
  const transferDateValue = input.transferDate ?? input.transfer_date;
  const notesValue = input.notes;
  const honorId = typeof honorIdValue === "string" ? honorIdValue.trim() : "";
  const transferReference = typeof transferReferenceValue === "string" ? transferReferenceValue.trim() : "";
  const transferProofPath = typeof transferProofValue === "string" ? transferProofValue.trim() : "";
  const transferDate = typeof transferDateValue === "string" ? transferDateValue.trim() : "";
  const disbursementNotes = typeof notesValue === "string" ? notesValue.trim() : "";
  const parsedTransferDate = new Date(`${transferDate}T00:00:00.000Z`);
  if (
    !UUID_PATTERN.test(honorId) || !transferReference || transferReference.length > 120 ||
    (transferProofPath && (!PROOF_PATH_PATTERN.test(transferProofPath) || !transferProofPath.startsWith(`${honorId}/`))) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(transferDate) || Number.isNaN(parsedTransferDate.getTime()) ||
    parsedTransferDate.toISOString().slice(0, 10) !== transferDate ||
    !disbursementNotes || disbursementNotes.length > 500
  ) {
    return jsonResponse({ error: "Honor, tanggal, referensi, bukti transfer, atau catatan tidak valid" }, 400);
  }

  const { data: honor, error: honorError } = await supabase
    .from("honors")
    .select("id, referee_id, event_id, amount, status, deleted_at, transfer_reference, transfer_proof_url, transfer_date, disbursement_notes, referee:profiles!referee_id(id, full_name, bank_name, bank_account_number, bank_account_holder), events!event_id(id, name, kabupaten_kota_id)")
    .eq("id", honorId)
    .is("deleted_at", null)
    .maybeSingle();
  if (honorError) return jsonResponse({ error: "Gagal membaca data honor" }, 500);
  if (!honor || !honor.event_id) return jsonResponse({ error: "Honor tidak ditemukan" }, 404);
  const event = Array.isArray(honor.events) ? honor.events[0] : honor.events;
  if (!event) return jsonResponse({ error: "Event honor tidak ditemukan" }, 404);
  const callerRole = caller.roles.includes("admin_provinsi") ? "admin_provinsi" : "admin_kab_kota";
  if (!canDisburseHonor(callerRole, caller.kabupatenKotaId, event.kabupaten_kota_id)) {
    return jsonResponse({ error: "Honor berada di luar wilayah admin" }, 403);
  }

  const referee = Array.isArray(honor.referee) ? honor.referee[0] : honor.referee;
  if (
    !referee ||
    !isBankAccountComplete(referee) ||
    !accountHolderMatchesReferee(referee.bank_account_holder ?? "", referee.full_name ?? "")
  ) {
    return jsonResponse({ error: "Informasi rekening wasit belum lengkap" }, 409);
  }

  if (transferProofPath) {
    const proofName = transferProofPath.slice(honorId.length + 1);
    const { data: proofFiles, error: proofError } = await supabase.storage
      .from("honor-proofs")
      .list(honorId, { search: proofName });
    if (proofError || !proofFiles?.some((file: { name: string }) => file.name === proofName)) {
      return jsonResponse({ error: "Bukti transfer belum tersedia di penyimpanan" }, 400);
    }
  }

  if (honor.status === "disbursed") {
    const sameTransfer = honor.transfer_reference === transferReference &&
      (honor.transfer_proof_url ?? "") === transferProofPath &&
      honor.transfer_date === transferDate &&
      honor.disbursement_notes === disbursementNotes;
    if (!sameTransfer) {
      return jsonResponse({ error: "Honor sudah dicairkan dengan rincian transfer berbeda" }, 409);
    }
    let notifications;
    try {
      notifications = await dispatchHonorStatusNotifications(supabase, honorId);
    } catch {
      notifications = { pending: true };
    }
    return jsonResponse({ success: true, honor_id: honorId, idempotent: true, notifications });
  }

  if (!isValidHonorTransition(honor.status, "disbursed")) {
    return jsonResponse({ error: "Honor harus berstatus verified sebelum dicairkan" }, 409);
  }

  const { data: updatedHonor, error: updateError } = await supabase
    .from("honors")
    .update({
      status: "disbursed",
      disbursed_at: new Date().toISOString(),
      disbursed_by: caller.user.id,
      transfer_proof_url: transferProofPath || null,
      transfer_reference: transferReference,
      payment_reference: transferReference,
      transfer_date: transferDate,
      disbursement_notes: disbursementNotes,
    })
    .eq("id", honorId)
    .eq("status", "verified")
    .is("deleted_at", null)
    .select("id, referee_id, amount")
    .maybeSingle();

  if (updateError) return jsonResponse({ error: "Gagal mencatat pencairan honor" }, 500);
  if (!updatedHonor) return jsonResponse({ error: "Status honor berubah. Muat ulang sebelum mencoba lagi." }, 409);

  let notifications;
  try {
    notifications = await dispatchHonorStatusNotifications(supabase, honorId);
  } catch {
    notifications = { pending: true };
  }

  return jsonResponse({
    success: true,
    honor_id: updatedHonor.id,
    notifications,
  });
}
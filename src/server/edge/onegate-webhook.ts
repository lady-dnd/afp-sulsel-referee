import { Deno, createClient } from "@/server/edge-runtime";

export type OneGateWebhookStatus = "sent" | "delivered" | "read" | "failed";

export interface OneGateWebhookPersistenceAdapter {
  upsertLedger: (row: Record<string, unknown>) => Promise<void>;
  insertAudit: (row: Record<string, unknown>) => Promise<void>;
}

let persistenceAdapterOverride: OneGateWebhookPersistenceAdapter | null = null;

export function setOneGateWebhookPersistenceAdapter(adapter: OneGateWebhookPersistenceAdapter | null): void {
  persistenceAdapterOverride = adapter;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status });
}

function normalizeStatus(value: unknown): OneGateWebhookStatus | null {
  if (typeof value !== "string") return null;
  const status = value.trim().toLowerCase();
  return ["sent", "delivered", "read", "failed"].includes(status)
    ? status as OneGateWebhookStatus
    : null;
}

function createPersistenceAdapter(): OneGateWebhookPersistenceAdapter | null {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return null;
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async upsertLedger(row) {
      const { error } = await supabase
        .from("message_delivery_ledger")
        .upsert(row, { onConflict: "idempotency_key", ignoreDuplicates: true });
      if (error) throw error;
    },
    async insertAudit(row) {
      const { error } = await supabase.from("audit_logs").insert(row);
      if (error) throw error;
    },
  };
}

export const handler = async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return jsonResponse({ success: false, error: "Method not allowed" }, 405);

  const configuredSecret = Deno.env.get("ONEGATE_WEBHOOK_SECRET")?.trim();
  const headerSecret = req.headers.get("X-Webhook-Secret")?.trim();
  const url = new URL(req.url);
  const querySecret = url.searchParams.get("secret")?.trim();
  if (!configuredSecret || (!headerSecret && !querySecret) || (headerSecret !== configuredSecret && querySecret !== configuredSecret)) {
    return jsonResponse({ success: false, error: "Webhook secret invalid" }, 401);
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON" }, 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return jsonResponse({ success: false, error: "Invalid payload" }, 400);
  }

  const body = payload as Record<string, unknown>;
  const data = body.data && typeof body.data === "object" ? body.data as Record<string, unknown> : body;
  const messageId = typeof data.messageId === "string" ? data.messageId.trim() : typeof body.messageId === "string" ? body.messageId.trim() : "";
  const status = normalizeStatus(data.status ?? body.status);
  if (!messageId || !status) return jsonResponse({ success: false, error: "Invalid OneGate event" }, 400);

  const timestamp = typeof data.timestamp === "string" ? data.timestamp : typeof body.timestamp === "string" ? body.timestamp : null;
  const logIdValue = data.logId ?? body.logId;
  const logId = typeof logIdValue === "number" && Number.isSafeInteger(logIdValue)
    ? logIdValue
    : typeof logIdValue === "string" && /^\d+$/.test(logIdValue.trim())
      ? Number(logIdValue)
      : 0;
  const normalizedStatus = status === "failed" ? "failed" : "sent";
  const idempotencyKey = `onegate:${messageId}:${status}:${timestamp ?? "unknown"}`;

  const adapter = persistenceAdapterOverride ?? createPersistenceAdapter();
  if (!adapter) return jsonResponse({ success: false, error: "Webhook persistence unavailable" }, 503);

  try {
    await adapter.upsertLedger({
      provider: "onegate",
      environment: "production",
      event_type: "send_status",
      provider_request_id: logId,
      provider_send_id: logId,
      provider_message_id: messageId,
      provider_status: status,
      normalized_status: normalizedStatus,
      payload_hash: await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(body)))
        .then((value) => Array.from(new Uint8Array(value)).map((byte) => byte.toString(16).padStart(2, "0")).join("")),
      idempotency_key: idempotencyKey,
      production: true,
      received_at: new Date().toISOString(),
      metadata: body,
    });
    await adapter.insertAudit({
      action: "ONEGATE_SEND_STATUS",
      entity_type: "message_delivery_ledger",
      entity_id: messageId,
      metadata: { message_id: messageId, status, timestamp },
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("onegate_webhook_persistence_failed", {
      messageId,
      error: error instanceof Error ? error.name : "unknown",
    });
    return jsonResponse({ success: false, error: "Webhook persistence failed" }, 500);
  }

  return jsonResponse({ success: true });
};

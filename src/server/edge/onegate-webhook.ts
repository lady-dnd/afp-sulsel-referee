import { Deno, createClient } from "@/server/edge-runtime";

export type OneGateWebhookStatus = "sent" | "delivered" | "read" | "failed";
export type OneGateWebhookEvent = "receipt" | "inbound_message" | "device_event" | "flat" | "ignored";

export interface OneGateWebhookPersistenceAdapter {
  upsertLedger: (row: Record<string, unknown>) => Promise<void>;
  insertAudit: (row: Record<string, unknown>) => Promise<void>;
  syncAssignmentStatus?: (messageId: string, status: "sent" | "failed", errorCode: string | null) => Promise<void>;
  syncCompletionStatus?: (messageId: string, status: "sent" | "failed", errorCode: string | null) => Promise<void>;
  syncAccountRegistrationStatus?: (messageId: string, status: "sent" | "failed", errorCode: string | null) => Promise<void>;
  syncAccountApprovalStatus?: (messageId: string, status: "sent" | "failed", errorCode: string | null) => Promise<void>;
  syncHonorStatus?: (messageId: string, status: "sent" | "failed", errorCode: string | null) => Promise<void>;
}

export interface ParsedOneGateWebhookEvent {
  event: OneGateWebhookEvent;
  messageId: string | null;
  status: OneGateWebhookStatus | null;
  normalizedStatus: "sent" | "failed" | "unknown" | null;
  sender: string | null;
  chatId: string | null;
  timestamp: number | string | null;
  logId: number | null;
  text: string | null;
  deviceId: string | null;
  deviceName: string | null;
  providerEvent: string | null;
  payload: Record<string, unknown>;
}

let persistenceAdapterOverride: OneGateWebhookPersistenceAdapter | null = null;

export function setOneGateWebhookPersistenceAdapter(adapter: OneGateWebhookPersistenceAdapter | null): void {
  persistenceAdapterOverride = adapter;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cleanString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function normalizeOneGateStatus(value: unknown): OneGateWebhookStatus | null {
  const status = cleanString(value)?.toLowerCase();
  if (status === "sent") return "sent";
  if (status === "delivered") return "delivered";
  if (status === "read") return "read";
  if (status === "failed") return "failed";
  return null;
}

function normalizeLedgerStatus(status: OneGateWebhookStatus | null): "sent" | "failed" | "unknown" {
  if (status === "failed") return "failed";
  if (status === "sent" || status === "delivered" || status === "read") return "sent";
  return "unknown";
}

export function generateOneGateRequestId(messageId: string, timestamp: number | string | null): number {
  if (typeof timestamp === "number" && Number.isSafeInteger(timestamp) && timestamp > 0) return timestamp;
  if (typeof timestamp === "string" && /^\d+$/.test(timestamp.trim())) {
    const numeric = Number(timestamp);
    if (Number.isSafeInteger(numeric) && numeric > 0) return numeric;
  }

  const seed = `${messageId}:${timestamp ?? "onegate"}`;
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 2147483646 + 1;
}

export function parseOneGateWebhookPayload(body: Record<string, unknown>): ParsedOneGateWebhookEvent | null {
  const payload = isRecord(body.payload) ? body.payload : null;
  const payloadEvent = cleanString(payload?.event);
  const nestedData = isRecord(payload?.data) ? payload.data : null;
  const nestedInfo = isRecord(nestedData?.Info) ? nestedData.Info : null;
  const nestedMessage = isRecord(nestedData?.Message) ? nestedData.Message : null;

  const eventName = payloadEvent ?? null;
  if (eventName === "Receipt") {
    const state = normalizeOneGateStatus(payload?.state);
    const messageId = cleanString(nestedInfo?.ID);
    const timestamp = typeof nestedInfo?.Timestamp === "number"
      ? nestedInfo.Timestamp
      : typeof nestedInfo?.Timestamp === "string"
        ? nestedInfo.Timestamp
        : null;
    const logIdValue = payload?.logId ?? body.logId;
    const numericLogId = typeof logIdValue === "number" && Number.isSafeInteger(logIdValue) && logIdValue > 0
      ? logIdValue
      : typeof logIdValue === "string" && /^\d+$/.test(logIdValue.trim())
        ? Number(logIdValue)
        : null;

    return {
      event: "receipt",
      messageId,
      status: state,
      normalizedStatus: normalizeLedgerStatus(state),
      sender: cleanString(nestedInfo?.Sender),
      chatId: cleanString(nestedInfo?.Chat),
      timestamp,
      logId: numericLogId && Number.isSafeInteger(numericLogId) && numericLogId > 0
        ? numericLogId
        : messageId
          ? generateOneGateRequestId(messageId, timestamp)
          : generateOneGateRequestId("receipt", timestamp),
      text: null,
      deviceId: cleanString(body.deviceId),
      deviceName: cleanString(body.deviceName),
      providerEvent: eventName,
      payload: body,
    };
  }

  if (eventName === "Message") {
    const isFromMe = nestedInfo?.IsFromMe === true;
    if (isFromMe) {
      return {
        event: "ignored",
        messageId: null,
        status: null,
        normalizedStatus: null,
        sender: null,
        chatId: null,
        timestamp: null,
        logId: null,
        text: null,
        deviceId: cleanString(body.deviceId),
        deviceName: cleanString(body.deviceName),
        providerEvent: eventName,
        payload: body,
      };
    }

    const messageId = cleanString(nestedInfo?.ID);
    const timestamp = typeof nestedInfo?.Timestamp === "number"
      ? nestedInfo.Timestamp
      : typeof nestedInfo?.Timestamp === "string"
        ? nestedInfo.Timestamp
        : null;
    const extendedText = isRecord(nestedMessage?.extendedTextMessage)
      ? cleanString(nestedMessage.extendedTextMessage.text)
      : null;
    const text = extendedText
      ?? cleanString(nestedMessage?.conversation)
      ?? cleanString(nestedMessage?.text)
      ?? cleanString(nestedMessage?.caption);

    const sender = cleanString(nestedInfo?.SenderAlt)
      ?? cleanString(nestedInfo?.Sender);

    return {
      event: "inbound_message",
      messageId,
      status: null,
      normalizedStatus: null,
      sender,
      chatId: cleanString(nestedInfo?.Chat),
      timestamp,
      logId: null,
      text,
      deviceId: cleanString(body.deviceId),
      deviceName: cleanString(body.deviceName),
      providerEvent: eventName,
      payload: body,
    };
  }

  if (eventName && ["Connected", "Disconnected", "LoggedOut"].includes(eventName)) {
    return {
      event: "device_event",
      messageId: null,
      status: null,
      normalizedStatus: null,
      sender: null,
      chatId: null,
      timestamp: null,
      logId: null,
      text: null,
      deviceId: cleanString(body.deviceId),
      deviceName: cleanString(body.deviceName),
      providerEvent: eventName,
      payload: body,
    };
  }

  const flatMessageId = cleanString(body.messageId) ?? cleanString(body.message_id);
  const flatStatus = normalizeOneGateStatus(body.status);
  if (flatMessageId && flatStatus) {
    const timestamp = typeof body.timestamp === "number" || typeof body.timestamp === "string"
      ? body.timestamp
      : null;
    const logIdValue = body.logId;
    let logId: number | null = null;
    if (typeof logIdValue === "number" && Number.isSafeInteger(logIdValue) && logIdValue > 0) {
      logId = logIdValue;
    } else if (typeof logIdValue === "string" && /^\d+$/.test(logIdValue.trim())) {
      const parsed = Number(logIdValue);
      if (Number.isSafeInteger(parsed) && parsed > 0) logId = parsed;
    }

    return {
      event: "flat",
      messageId: flatMessageId,
      status: flatStatus,
      normalizedStatus: normalizeLedgerStatus(flatStatus),
      sender: cleanString(body.sender),
      chatId: cleanString(body.chatId),
      timestamp,
      logId: logId ?? generateOneGateRequestId(flatMessageId, timestamp),
      text: cleanString(body.text),
      deviceId: cleanString(body.deviceId),
      deviceName: cleanString(body.deviceName),
      providerEvent: "flat",
      payload: body,
    };
  }

  return null;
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
    async syncAssignmentStatus(messageId, status, errorCode) {
      const { error } = await supabase
        .from("assignment_notifications")
        .update({
          whatsapp_status: status,
          whatsapp_error_code: errorCode,
          ...(status === "sent" ? { whatsapp_sent_at: new Date().toISOString() } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("whatsapp_message_id", messageId);
      if (error) throw error;
    },
    async syncCompletionStatus(messageId, status, errorCode) {
      const { error } = await supabase
        .from("event_completion_notifications")
        .update({
          status,
          error_code: errorCode,
          updated_at: new Date().toISOString(),
        })
        .eq("provider_message_id", messageId);
      if (error) throw error;
    },
    async syncAccountRegistrationStatus(messageId, status, errorCode) {
      const { error } = await supabase
        .from("account_registration_whatsapp_notifications")
        .update({
          whatsapp_status: status,
          whatsapp_error_code: errorCode,
          sent_at: status === "sent" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("whatsapp_message_id", messageId);
      if (error) throw error;
    },
    async syncAccountApprovalStatus(messageId, status, errorCode) {
      const { error } = await supabase
        .from("account_approval_whatsapp_notifications")
        .update({
          whatsapp_status: status,
          whatsapp_error_code: errorCode,
          sent_at: status === "sent" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("whatsapp_message_id", messageId);
      if (error) throw error;
    },
    async syncHonorStatus(messageId, status, errorCode) {
      const { error } = await supabase
        .from("honor_status_notification_outbox")
        .update({
          delivery_status: status,
          error_code: errorCode,
          sent_at: status === "sent" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("channel", "whatsapp")
        .eq("provider_message_id", messageId);
      if (error) throw error;
    },
  };
}

async function payloadHash(payload: Record<string, unknown>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const handler = async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return jsonResponse({ success: false, error: "Method not allowed" }, 405);

  const configuredSecret = Deno.env.get("ONEGATE_WEBHOOK_SECRET")?.trim();
  const headerSecret = req.headers.get("X-Webhook-Secret")?.trim();
  const url = new URL(req.url);
  const querySecret = url.searchParams.get("secret")?.trim();
  const secretMatches = Boolean(
    configuredSecret
    && ((querySecret && querySecret === configuredSecret) || (headerSecret && headerSecret === configuredSecret)),
  );
  if (!configuredSecret || !secretMatches) {
    return jsonResponse({ success: false, error: "Webhook secret invalid" }, 401);
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON" }, 400);
  }
  if (!isRecord(payload)) {
    return jsonResponse({ success: false, error: "Invalid payload" }, 400);
  }

  const parsed = parseOneGateWebhookPayload(payload);
  if (!parsed) {
    return jsonResponse({ success: false, error: "Invalid OneGate event" }, 400);
  }

  const adapter = persistenceAdapterOverride ?? createPersistenceAdapter();
  if (!adapter) return jsonResponse({ success: false, error: "Webhook persistence unavailable" }, 503);

  try {
    if (parsed.event === "ignored") {
      return jsonResponse({ success: true, event: "ignored" });
    }

    if (parsed.event === "receipt" || parsed.event === "flat") {
      if (!parsed.messageId || !parsed.status || !parsed.normalizedStatus) {
        return jsonResponse({ success: false, error: "Invalid OneGate event" }, 400);
      }

      const timestampKey = parsed.timestamp ?? "unknown";
      await adapter.upsertLedger({
        provider: "onegate",
        environment: "production",
        event_type: "send_status",
        provider_request_id: parsed.logId!,
        provider_send_id: parsed.logId!,
        provider_message_id: parsed.messageId,
        provider_status: parsed.status,
        normalized_status: parsed.normalizedStatus,
        payload_hash: await payloadHash(payload),
        idempotency_key: `onegate:${parsed.messageId}:${parsed.status}:${timestampKey}`,
        production: true,
        received_at: new Date().toISOString(),
        metadata: {
          ...parsed.payload,
          sender: parsed.sender,
          chat_id: parsed.chatId,
          device_id: parsed.deviceId,
          device_name: parsed.deviceName,
        },
      });
      await adapter.insertAudit({
        action: "ONEGATE_DELIVERY_RECEIPT",
        entity_type: "message_delivery_ledger",
        entity_id: parsed.messageId,
        metadata: {
          message_id: parsed.messageId,
          status: parsed.status,
          normalized_status: parsed.normalizedStatus,
          timestamp: parsed.timestamp,
          log_id: parsed.logId,
          sender: parsed.sender,
          chat_id: parsed.chatId,
        },
        created_at: new Date().toISOString(),
      });

      const notificationStatus = parsed.normalizedStatus === "failed" ? "failed" : "sent";
      const notificationError = notificationStatus === "failed" ? "ONEGATE_DELIVERY_FAILED" : null;
      const statusSyncs = [
        adapter.syncAssignmentStatus?.(parsed.messageId, notificationStatus, notificationError),
        adapter.syncCompletionStatus?.(parsed.messageId, notificationStatus, notificationError),
        adapter.syncAccountRegistrationStatus?.(parsed.messageId, notificationStatus, notificationError),
        adapter.syncAccountApprovalStatus?.(parsed.messageId, notificationStatus, notificationError),
        adapter.syncHonorStatus?.(parsed.messageId, notificationStatus, notificationError),
      ].filter((sync): sync is Promise<void> => sync !== undefined);
      const statusResults = await Promise.allSettled(statusSyncs);
      for (const result of statusResults) {
        if (result.status === "rejected") {
          console.error("onegate_webhook_notification_sync_failed", {
            messageId: parsed.messageId,
            status: notificationStatus,
            error: result.reason instanceof Error ? result.reason.message : "unknown",
          });
        }
      }

      return jsonResponse({ success: true, event: "receipt", status: parsed.normalizedStatus });
    }

    if (parsed.event === "inbound_message") {
      await adapter.insertAudit({
        action: "ONEGATE_INBOUND_MESSAGE",
        entity_type: "whatsapp_message",
        entity_id: parsed.messageId,
        metadata: {
          message_id: parsed.messageId,
          sender: parsed.sender,
          chat_id: parsed.chatId,
          text: parsed.text,
          timestamp: parsed.timestamp,
          device_id: parsed.deviceId,
          device_name: parsed.deviceName,
        },
        created_at: new Date().toISOString(),
      });
      return jsonResponse({ success: true, event: "inbound_message" });
    }

    await adapter.insertAudit({
      action: "ONEGATE_DEVICE_EVENT",
      entity_type: "whatsapp_device",
      entity_id: parsed.deviceId,
      metadata: {
        provider_event: parsed.providerEvent,
        device_id: parsed.deviceId,
        device_name: parsed.deviceName,
      },
      created_at: new Date().toISOString(),
    });
    return jsonResponse({ success: true, event: "device_event" });
  } catch (error) {
    console.error("onegate_webhook_persistence_failed", {
      event: parsed.event,
      error: error instanceof Error ? error.name : "unknown",
    });
    return jsonResponse({ success: false, error: "Webhook persistence failed" }, 500);
  }
};

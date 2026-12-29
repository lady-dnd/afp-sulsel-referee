import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  handler,
  setOneGateWebhookPersistenceAdapter,
  type OneGateWebhookPersistenceAdapter,
} from "@/server/edge/onegate-webhook";

const secret = "og_whsec_afpsulsel2026";

function createRequest(options: {
  method?: string;
  secret?: string;
  headerSecret?: string;
  body?: unknown;
  rawBody?: string;
} = {}): Request {
  const method = options.method ?? "POST";
  const url = new URL("https://example.com/api/public/onegate-webhook");
  if (options.secret !== undefined) url.searchParams.set("secret", options.secret);
  const headers = new Headers({ "Content-Type": "application/json" });
  if (options.headerSecret !== undefined) headers.set("X-Webhook-Secret", options.headerSecret);
  return new Request(url, {
    method,
    headers,
    body: method === "GET" || method === "HEAD"
      ? undefined
      : options.rawBody ?? JSON.stringify(options.body ?? {}),
  });
}

function receipt(state: "Delivered" | "Read" | "Sent" | "Failed") {
  return {
    deviceId: "64a8271e-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
    deviceName: "CS 1",
    payload: {
      event: "Receipt",
      instanceId: "instance-1",
      state,
      data: {
        Info: {
          Chat: "6281234567890@s.whatsapp.net",
          Sender: "6281234567890@s.whatsapp.net",
          IsFromMe: true,
          ID: "3EB0A1B2C3D4E5F6",
          Timestamp: 1796605046,
          PushName: "Wasit Sulsel",
          Type: "text",
        },
      },
    },
  };
}

describe("OneGate webhook", () => {
  let adapter: OneGateWebhookPersistenceAdapter;

  beforeEach(() => {
    vi.stubEnv("ONEGATE_WEBHOOK_SECRET", secret);
    adapter = {
      upsertLedger: vi.fn(async () => undefined),
      insertAudit: vi.fn(async () => undefined),
      syncAssignmentStatus: vi.fn(async () => undefined),
      syncCompletionStatus: vi.fn(async () => undefined),
      syncAccountRegistrationStatus: vi.fn(async () => undefined),
      syncAccountApprovalStatus: vi.fn(async () => undefined),
      syncHonorStatus: vi.fn(async () => undefined),
    };
    setOneGateWebhookPersistenceAdapter(adapter);
  });

  afterEach(() => {
    setOneGateWebhookPersistenceAdapter(null);
    vi.unstubAllEnvs();
  });

  it("rejects methods other than POST", async () => {
    const response = await handler(createRequest({ method: "GET", secret }));
    expect(response.status).toBe(405);
    expect(await response.json()).toEqual({ success: false, error: "Method not allowed" });
  });

  it("rejects a missing or mismatched secret", async () => {
    const missing = await handler(createRequest({ body: {} }));
    expect(missing.status).toBe(401);

    const mismatched = await handler(createRequest({ secret: "wrong", body: {} }));
    expect(mismatched.status).toBe(401);
  });

  it("accepts the secret query parameter", async () => {
    const response = await handler(createRequest({ secret, body: {
      deviceId: "device-1",
      payload: { event: "Connected" },
    } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, event: "device_event" });
  });

  it("accepts the secret header fallback", async () => {
    const response = await handler(createRequest({ headerSecret: secret, body: {
      deviceId: "device-1",
      payload: { event: "Disconnected" },
    } }));
    expect(response.status).toBe(200);
  });

  it.each([
    ["Delivered", "sent"],
    ["Read", "sent"],
    ["Failed", "failed"],
  ] as const)("processes Receipt state %s", async (state, normalizedStatus) => {
    const response = await handler(createRequest({ secret, body: receipt(state) }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, event: "receipt", status: normalizedStatus });

    expect(adapter.upsertLedger).toHaveBeenCalledTimes(1);
    const ledger = vi.mocked(adapter.upsertLedger).mock.calls[0][0];
    expect(ledger.provider).toBe("onegate");
    expect(ledger.environment).toBe("production");
    expect(ledger.event_type).toBe("send_status");
    expect(ledger.normalized_status).toBe(normalizedStatus);
    expect(ledger.provider_message_id).toBe("3EB0A1B2C3D4E5F6");
    expect(ledger.provider_request_id).toBeTypeOf("number");
    expect(Number(ledger.provider_request_id)).toBeGreaterThan(0);

    expect(adapter.insertAudit).toHaveBeenCalledTimes(1);
    expect(vi.mocked(adapter.insertAudit).mock.calls[0][0]).toMatchObject({
      action: "ONEGATE_DELIVERY_RECEIPT",
      entity_type: "message_delivery_ledger",
      entity_id: "3EB0A1B2C3D4E5F6",
    });
    expect(adapter.syncAccountRegistrationStatus).toHaveBeenCalledWith(
      "3EB0A1B2C3D4E5F6",
      normalizedStatus,
      normalizedStatus === "failed" ? "ONEGATE_DELIVERY_FAILED" : null,
    );
    expect(adapter.syncAccountApprovalStatus).toHaveBeenCalledWith(
      "3EB0A1B2C3D4E5F6",
      normalizedStatus,
      normalizedStatus === "failed" ? "ONEGATE_DELIVERY_FAILED" : null,
    );
    expect(adapter.syncHonorStatus).toHaveBeenCalledWith(
      "3EB0A1B2C3D4E5F6",
      normalizedStatus,
      normalizedStatus === "failed" ? "ONEGATE_DELIVERY_FAILED" : null,
    );
  });

  it("ignores inbound Message events marked as sent by this device", async () => {
    const body = {
      deviceId: "64a8271e-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      payload: {
        event: "Message",
        data: {
          Info: { IsFromMe: true, ID: "3EB0OUTGOING", Type: "text" },
          Message: { conversation: "Pesan keluar" },
        },
      },
    };

    const response = await handler(createRequest({ secret, body }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, event: "ignored" });
    expect(adapter.insertAudit).not.toHaveBeenCalled();
  });

  it("reads extended text and SenderAlt from an inbound Message event", async () => {
    const body = {
      deviceId: "64a8271e-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      payload: {
        event: "Message",
        data: {
          Info: {
            Chat: "1234567890@lid",
            Sender: "1234567890@s.whatsapp.net",
            SenderAlt: "6281234567890@s.whatsapp.net",
            IsFromMe: false,
            ID: "3EB0EXTENDED",
            Type: "text",
          },
          Message: { extendedTextMessage: { text: "Pesan teks yang panjang" } },
        },
      },
    };

    const response = await handler(createRequest({ secret, body }));
    expect(response.status).toBe(200);
    expect(adapter.insertAudit).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({
        sender: "6281234567890@s.whatsapp.net",
        text: "Pesan teks yang panjang",
      }),
    }));
  });

  it("processes an inbound Message event", async () => {
    const body = {
      deviceId: "64a8271e-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      deviceName: "CS 1",
      payload: {
        event: "Message",
        instanceId: "instance-1",
        data: {
          Info: {
            Chat: "6281234567890@s.whatsapp.net",
            Sender: "6281234567890@s.whatsapp.net",
            IsFromMe: false,
            ID: "3EB099988877",
            Timestamp: 1796605050,
            PushName: "Ahmad Wasit",
            Type: "text",
          },
          Message: { conversation: "Saya konfirmasi penugasan laga final" },
        },
      },
    };

    const response = await handler(createRequest({ secret, body }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, event: "inbound_message" });
    expect(adapter.upsertLedger).not.toHaveBeenCalled();
    expect(adapter.insertAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "ONEGATE_INBOUND_MESSAGE",
      entity_type: "whatsapp_message",
      metadata: expect.objectContaining({
        sender: "6281234567890@s.whatsapp.net",
        text: "Saya konfirmasi penugasan laga final",
      }),
    }));
  });

  it.each(["Connected", "Disconnected", "LoggedOut"])("processes %s device events", async (providerEvent) => {
    const response = await handler(createRequest({ secret, body: {
      deviceId: "64a8271e-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      deviceName: "CS 1",
      payload: { event: providerEvent },
    } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, event: "device_event" });
    expect(adapter.upsertLedger).not.toHaveBeenCalled();
    expect(adapter.insertAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "ONEGATE_DEVICE_EVENT",
      entity_type: "whatsapp_device",
      metadata: expect.objectContaining({ provider_event: providerEvent }),
    }));
  });

  it("processes legacy flat events", async () => {
    const response = await handler(createRequest({ secret, body: {
      messageId: "MSG123",
      status: "delivered",
      logId: 12345,
      timestamp: "2026-12-07T00:00:00Z",
    } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, event: "receipt", status: "sent" });

    const ledger = vi.mocked(adapter.upsertLedger).mock.calls[0][0];
    expect(ledger.provider_request_id).toBe(12345);
    expect(ledger.provider_send_id).toBe(12345);
    expect(ledger.provider_message_id).toBe("MSG123");
  });

  it("continues syncing other notification tables when one table update fails", async () => {
    vi.mocked(adapter.syncAssignmentStatus!).mockRejectedValueOnce(new Error("assignment table unavailable"));

    const response = await handler(createRequest({ secret, body: receipt("Delivered") }));

    expect(response.status).toBe(200);
    expect(adapter.syncAccountRegistrationStatus).toHaveBeenCalledWith(
      "3EB0A1B2C3D4E5F6",
      "sent",
      null,
    );
    expect(adapter.syncAccountApprovalStatus).toHaveBeenCalledWith(
      "3EB0A1B2C3D4E5F6",
      "sent",
      null,
    );
    expect(adapter.syncHonorStatus).toHaveBeenCalledWith(
      "3EB0A1B2C3D4E5F6",
      "sent",
      null,
    );
  });

  it("rejects malformed JSON", async () => {
    const response = await handler(createRequest({ secret, rawBody: "{" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ success: false, error: "Invalid JSON" });
  });

  it("rejects invalid JSON shapes and unsupported events", async () => {
    const shape = await handler(createRequest({ secret, body: [] }));
    expect(shape.status).toBe(400);

    const unsupported = await handler(createRequest({ secret, body: {
      payload: { event: "Unknown" },
    } }));
    expect(unsupported.status).toBe(400);
  });

  it("returns HTTP 500 when persistence throws", async () => {
    setOneGateWebhookPersistenceAdapter({
      upsertLedger: vi.fn(async () => { throw new Error("database unavailable"); }),
      insertAudit: vi.fn(async () => undefined),
    });

    const response = await handler(createRequest({ secret, body: receipt("Delivered") }));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ success: false, error: "Webhook persistence failed" });
  });
});

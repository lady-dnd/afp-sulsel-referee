import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  provider: vi.fn(),
  recipients: [] as { user_id: string; role: string; phone: string }[],
  claimed: new Set<string>(),
  updates: [] as { id: string; values: Record<string, unknown> }[],
  rows: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/notificationOrchestrator", () => ({
  normalizeWhatsAppNumber: (value: unknown) => {
    if (typeof value !== "string") return null;
    const normalized = value.replace(/\D/g, "");
    return /^62[0-9]{9,13}$/.test(normalized) ? normalized : null;
  },
}));

vi.mock("@/server/edge/_shared/whatsapp-template-delivery", () => ({
  getActiveWhatsAppProvider: mocks.provider,
  sendWhatsAppTemplate: mocks.send,
}));

import { dispatchAdminWhatsAppFanout } from "@/server/edge/_shared/admin-whatsapp-fanout";

function makeSupabase() {
  return {
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === "resolve_admin_whatsapp_recipients") return { data: mocks.recipients, error: null };
      if (name === "claim_admin_whatsapp_notification") {
        const id = String(args._notification_id);
        const row = mocks.rows.find((candidate) => candidate.id === id);
        if (!row || Number(row.attempts ?? 0) >= 5) return { data: false, error: null };
        const lastAttempt = typeof row.last_attempt_at === "string" ? Date.parse(row.last_attempt_at) : 0;
        const staleSending = row.whatsapp_status === "sending" && lastAttempt <= Date.now() - 15 * 60 * 1000;
        if (row.whatsapp_status !== "pending" && row.whatsapp_status !== "failed" && !staleSending) {
          return { data: false, error: null };
        }
        Object.assign(row, {
          whatsapp_status: "sending",
          attempts: Number(row.attempts ?? 0) + 1,
          last_attempt_at: new Date().toISOString(),
        });
        return { data: true, error: null };
      }
      throw new Error(`Unexpected RPC ${name}`);
    }),
    from: vi.fn(() => ({
      upsert: vi.fn(async (values: Record<string, unknown>[]) => {
        for (const value of values) {
          if (!mocks.rows.some((row) => row.recipient_phone_hash === value.recipient_phone_hash)) {
            mocks.rows.push({
              ...value,
              id: `outbox-${mocks.rows.length + 1}`,
              whatsapp_status: "pending",
              attempts: 0,
              last_attempt_at: null,
            });
          }
        }
        return { error: null };
      }),
      select: vi.fn(() => {
        const query = {
          eq: vi.fn(() => query),
          or: vi.fn(() => query),
          then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: mocks.rows.map((row) => ({
            id: row.id,
            recipient_phone_hash: row.recipient_phone_hash,
          })), error: null }).then(resolve),
        };
        return query;
      }),
      update: vi.fn((values: Record<string, unknown>) => {
        let id = "";
        const query = {
          eq: vi.fn((column: string, value: unknown) => {
            if (column === "id") id = String(value);
            return query;
          }),
          then: (resolve: (value: unknown) => unknown) => {
            mocks.updates.push({ id, values });
            const row = mocks.rows.find((candidate) => candidate.id === id);
            if (row) Object.assign(row, values);
            return Promise.resolve({ data: null, error: null }).then(resolve);
          },
        };
        return query;
      }),
    })),
  };
}

function input(supabase: ReturnType<typeof makeSupabase>) {
  return {
    supabase: supabase as never,
    notificationType: "account_registration_pending" as const,
    entityId: "user-1",
    kabupatenKotaId: "region-1",
    content: { variables: { full_name: "Ayu" }, text: "Akun baru perlu ditinjau." },
    metaTemplateName: "afp_sulsel_admin_account_pending",
    onegateTemplateId: "approved-template",
  };
}

describe("admin WhatsApp fan-out", () => {
  beforeEach(() => {
    mocks.send.mockReset();
    mocks.provider.mockReset();
    mocks.claimed.clear();
    mocks.updates.length = 0;
    mocks.rows.length = 0;
    mocks.provider.mockResolvedValue("onegate");
    mocks.send.mockResolvedValue({ ok: true, provider: "onegate", messageId: "msg-1", requestId: "req-1" });
    mocks.recipients = [{ user_id: "admin-1", role: "admin_provinsi", phone: "6281234567890" }];
  });

  it("deduplicates normalized numbers and uses an atomic claim for concurrent dispatches", async () => {
    mocks.recipients.push({ user_id: "admin-2", role: "admin_kab_kota", phone: "+62 812-3456-7890" });
    const supabase = makeSupabase();

    await Promise.all([
      dispatchAdminWhatsAppFanout(input(supabase as never)),
      dispatchAdminWhatsAppFanout(input(supabase as never)),
    ]);

    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.rows).toHaveLength(1);
    expect(mocks.send.mock.calls[0]?.[1]).toMatchObject({ text: "Akun baru perlu ditinjau." });
  });

  it("continues delivery after one recipient fails", async () => {
    mocks.recipients = [
      { user_id: "admin-1", role: "admin_provinsi", phone: "6281234567890" },
      { user_id: "admin-2", role: "admin_kab_kota", phone: "6281234567891" },
    ];
    const supabase = makeSupabase();
    mocks.send.mockImplementation(async (provider: string, request: { phone: string }) => {
      if (request.phone.endsWith("7890")) throw new Error("provider error");
      return { ok: true, provider, messageId: "msg-2", requestId: null };
    });

    const result = await dispatchAdminWhatsAppFanout(input(supabase as never));

    expect(result).toEqual({ sent: 1, failed: 1, skipped: 0 });
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.updates.map((update) => update.values.whatsapp_status)).toContain("failed");
    expect(mocks.updates.map((update) => update.values.whatsapp_status)).toContain("sent");
  });

  it("retries a failed outbox row on a later dispatch", async () => {
    const supabase = makeSupabase();
    mocks.send.mockRejectedValueOnce(new Error("temporary provider error"));

    const first = await dispatchAdminWhatsAppFanout(input(supabase as never));
    mocks.send.mockResolvedValue({ ok: true, provider: "onegate", messageId: "msg-retry", requestId: null });
    const second = await dispatchAdminWhatsAppFanout(input(supabase as never));

    expect(first).toEqual({ sent: 0, failed: 1, skipped: 0 });
    expect(second).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.rows[0]?.whatsapp_status).toBe("sent");
    expect(mocks.rows[0]?.attempts).toBe(2);
  });
});
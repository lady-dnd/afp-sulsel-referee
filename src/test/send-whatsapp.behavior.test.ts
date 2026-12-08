import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { sendOneGateMessage, validateOneGateBaseUrl } from "@/server/edge/send-whatsapp";

beforeEach(() => {
  vi.stubEnv("ONEGATE_API_KEY", "og_dev_test");
  vi.stubEnv("ONEGATE_DEVICE_KEY", "");
  vi.stubEnv("ONEGATE_API_BASE_URL", "https://api.onegate.id/onegate/v1/messages/send");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("send-whatsapp OneGate behavior", () => {
  it("sends text fallback payload", async () => {
    vi.stubEnv("ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID", "");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { logId: 77, messageId: "MSG77", to: "6281234567890" },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await sendOneGateMessage({
      to: "6281234567890",
      type: "template",
      template: { name: "afp_sulsel_penugasan_wasit", language: "id", parameters: ["Wasit", "Utama", "Final"] },
    });

    expect(response.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0];
    const payload = JSON.parse(String(init.body));
    expect(payload.to).toBe("6281234567890");
    expect(payload.text).toBeTypeOf("string");
  });

  it("rejects success without messageId", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, data: {} }), { status: 200 })));
    const response = await sendOneGateMessage({
      to: "6281234567890",
      type: "template",
      template: { name: "test", language: "id", parameters: [] },
    });
    expect(response.status).toBe(502);
  });

  it("rejects external SSRF targets", () => {
    expect(validateOneGateBaseUrl("https://127.0.0.1/onegate/v1/messages/send").ok).toBe(false);
    expect(validateOneGateBaseUrl("https://api.onegate.id.attacker.test/onegate/v1/messages/send").ok).toBe(false);
  });

  it("returns 422 instead of 503 when OneGate credentials are missing", async () => {
    vi.stubEnv("ONEGATE_API_KEY", "");
    vi.stubEnv("ONEGATE_DEVICE_KEY", "");
    const response = await sendOneGateMessage({
      to: "6281234567890",
      type: "template",
      template: { name: "hello_world", language: "en_US", parameters: [] },
    });

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "WHATSAPP_NOT_CONFIGURED",
    });
  });

  it("uses a non-empty fallback text for test messages without parameters", async () => {
    vi.stubEnv("ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID", "assignment-template-must-not-be-used");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { logId: 88, messageId: "MSG88", to: "6281234567890" },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await sendOneGateMessage({
      to: "6281234567890",
      type: "template",
      template: { name: "hello_world", language: "en_US", parameters: [] },
    });

    expect(response.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0];
    const payload = JSON.parse(String(init.body));
    expect(payload).toEqual({
      to: "6281234567890",
      text: "Uji coba koneksi WhatsApp Gateway AFP Sulsel berhasil terhubung.",
    });
  });

  it("sends all seven official assignment variables when a template is configured", async () => {
    vi.stubEnv("ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID", "assignment-template");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { logId: 99, messageId: "MSG99" },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await sendOneGateMessage({
      to: "6281234567890",
      type: "template",
      template: {
        name: "afp_sulsel_penugasan_wasit",
        language: "id",
        parameters: ["Referee", "Main Referee", "Competition", "15:00", "2026-12-08", "Venue", "Confirmed"],
      },
    });

    expect(response.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init.body))).toEqual({
      to: "6281234567890",
      templateId: "assignment-template",
      variables: {
        referee_name: "Referee",
        assignment_role: "Main Referee",
        competition_name: "Competition",
        kickoff_time: "15:00",
        match_date: "2026-12-08",
        venue: "Venue",
        assignment_status: "Confirmed",
      },
    });
  });
});

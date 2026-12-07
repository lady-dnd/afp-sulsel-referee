import { describe, expect, it, vi, afterEach } from "vitest";
import { sendOneGateMessage, validateOneGateBaseUrl } from "@/server/edge/send-whatsapp";

afterEach(() => vi.unstubAllGlobals());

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
    }, "user-1", "og_dev_test", "https://api.onegate.id/onegate/v1/messages/send");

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
    }, "user-1", "og_dev_test", "https://api.onegate.id/onegate/v1/messages/send");
    expect(response.status).toBe(502);
  });

  it("rejects external SSRF targets", () => {
    expect(validateOneGateBaseUrl("https://127.0.0.1/onegate/v1/messages/send").ok).toBe(false);
    expect(validateOneGateBaseUrl("https://api.onegate.id.attacker.test/onegate/v1/messages/send").ok).toBe(false);
  });

  it("returns 422 instead of 503 when OneGate credentials are missing", async () => {
    const response = await sendOneGateMessage({
      to: "6281234567890",
      type: "template",
      template: { name: "hello_world", language: "en_US", parameters: [] },
    }, "user-1", "", "https://api.onegate.id/onegate/v1/messages/send");

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "WhatsApp belum dikonfigurasi",
    });
  });

  it("uses a non-empty fallback text for test messages without parameters", async () => {
    vi.stubEnv("ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID", "");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { logId: 88, messageId: "MSG88", to: "6281234567890" },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await sendOneGateMessage({
      to: "6281234567890",
      type: "template",
      template: { name: "hello_world", language: "en_US", parameters: [] },
    }, "user-1", "og_dev_test", "https://api.onegate.id/onegate/v1/messages/send");

    expect(response.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0];
    const payload = JSON.parse(String(init.body));
    expect(payload.text).toBe("Pesan uji coba WhatsApp AFP Sulsel");
  });
});

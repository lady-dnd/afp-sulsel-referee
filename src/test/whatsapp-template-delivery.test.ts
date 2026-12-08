import { afterEach, describe, expect, it, vi } from "vitest";
import { sendWhatsAppTemplate, validateOneGateBaseUrl } from "@/server/edge/_shared/whatsapp-template-delivery";
import { sendHonorStatusWhatsApp } from "@/server/edge/_shared/honor-disbursement-whatsapp";

const request = {
  phone: "6281234567890",
  metaTemplateName: "afp_sulsel_event_selesai_honor",
  metaTemplateLanguage: "id",
  metaParameters: [{ text: "Wasit Satu" }, { text: "Final Sulsel" }, { text: "Wasit Utama" }],
  onegateTemplateId: "3210-template",
  onegateVariables: { referee_name: "Wasit Satu", event_name: "Final Sulsel", role_label: "Wasit Utama" },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("OneGate shared WhatsApp delivery", () => {
  it("allows only the api.onegate.id HTTPS endpoint", () => {
    expect(validateOneGateBaseUrl("https://api.onegate.id/onegate/v1/messages/send").ok).toBe(true);
    expect(validateOneGateBaseUrl("https://evil.example/onegate/v1/messages/send").ok).toBe(false);
    expect(validateOneGateBaseUrl("http://api.onegate.id/onegate/v1/messages/send").ok).toBe(false);
    expect(validateOneGateBaseUrl("https://api.onegate.id:8443/onegate/v1/messages/send").ok).toBe(false);
    expect(validateOneGateBaseUrl("https://user:pass@api.onegate.id/onegate/v1/messages/send").ok).toBe(false);
  });

  it("sends template variables with the X-API-Key header", async () => {
    vi.stubEnv("ONEGATE_API_KEY", "og_grp_test-key");
    vi.stubEnv("ONEGATE_API_BASE_URL", "https://api.onegate.id/onegate/v1/messages/send");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { logId: 1024, messageId: "3EB0A1B2C3D4E5F6" },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendWhatsAppTemplate("onegate", request);
    const [url, init] = fetchMock.mock.calls[0];

    expect(String(url)).toBe("https://api.onegate.id/onegate/v1/messages/send");
    expect(init.headers).toMatchObject({ "X-API-Key": "og_grp_test-key", "Content-Type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({
      to: "6281234567890",
      templateId: "3210-template",
      variables: request.onegateVariables,
    });
    expect(result).toEqual({ ok: true, provider: "onegate", messageId: "3EB0A1B2C3D4E5F6", requestId: "1024" });
  });

  it("falls back to text when no template ID is configured", async () => {
    vi.stubEnv("ONEGATE_API_KEY", "og_dev_test-key");
    vi.stubEnv("ONEGATE_API_BASE_URL", "https://api.onegate.id/onegate/v1/messages/send");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { logId: 12, messageId: "MSG-12" },
    }), { status: 200 })));

    const result = await sendWhatsAppTemplate("onegate", { ...request, onegateTemplateId: undefined, text: "Pesan uji" });
    expect(result.ok).toBe(true);
  });

  it("rejects an external base URL before fetch", async () => {
    vi.stubEnv("ONEGATE_API_KEY", "og_dev_test-key");
    vi.stubEnv("ONEGATE_API_BASE_URL", "https://evil.example/onegate/v1/messages/send");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendWhatsAppTemplate("onegate", request)).resolves.toMatchObject({
      ok: false,
      provider: "onegate",
      errorCode: "WHATSAPP_NOT_CONFIGURED",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("honor WhatsApp delivery", () => {
  function oneGateSettings() {
    return {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { value: "onegate" }, error: null }),
          }),
        }),
      }),
    };
  }

  it("maps verified honor variables to the verified OneGate template", async () => {
    vi.stubEnv("ONEGATE_API_KEY", "og_dev_test-key");
    vi.stubEnv("ONEGATE_API_BASE_URL", "https://api.onegate.id/onegate/v1/messages/send");
    vi.stubEnv("ONEGATE_HONOR_VERIFIED_TEMPLATE_ID", "honor-verified");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { messageId: "HONOR-VERIFIED" },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendHonorStatusWhatsApp(oneGateSettings(), "081234567890", {
      refereeName: "Wasit Satu",
      eventName: "Final Sulsel",
      amount: 100000,
      paymentReference: "PAY-1",
    }, "verified");

    const [, init] = fetchMock.mock.calls[0];
    expect(result).toEqual({ status: "sent", messageId: "HONOR-VERIFIED" });
    expect(JSON.parse(String(init.body))).toEqual({
      to: "6281234567890",
      templateId: "honor-verified",
      variables: {
        referee_name: "Wasit Satu",
        event_name: "Final Sulsel",
        amount: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(100000),
      },
    });
  });

  it("maps disbursed honor variables and payment reference to OneGate", async () => {
    vi.stubEnv("ONEGATE_API_KEY", "og_dev_test-key");
    vi.stubEnv("ONEGATE_API_BASE_URL", "https://api.onegate.id/onegate/v1/messages/send");
    vi.stubEnv("ONEGATE_HONOR_TEMPLATE_ID", "honor-disbursed");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { messageId: "HONOR-DISBURSED" },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendHonorStatusWhatsApp(oneGateSettings(), "081234567890", {
      refereeName: "Wasit Satu",
      eventName: "Final Sulsel",
      amount: 100000,
      paymentReference: "PAY-1",
    }, "disbursed");

    const [, init] = fetchMock.mock.calls[0];
    expect(result).toEqual({ status: "sent", messageId: "HONOR-DISBURSED" });
    expect(JSON.parse(String(init.body))).toEqual({
      to: "6281234567890",
      templateId: "honor-disbursed",
      variables: {
        referee_name: "Wasit Satu",
        event_name: "Final Sulsel",
        amount: new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(100000),
        payment_reference: "PAY-1",
      },
    });
  });
});

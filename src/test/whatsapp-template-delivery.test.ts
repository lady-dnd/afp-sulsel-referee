import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  getActiveWhatsAppProvider,
  sendWhatsAppTemplate,
} from "@/server/edge/_shared/whatsapp-template-delivery";

const request = {
  phone: "6281234567890",
  metaTemplateName: "afp_sulsel_event_selesai_honor",
  metaTemplateLanguage: "id",
  metaParameters: [
    { text: "Wasit Satu" },
    { text: "Final Sulsel" },
    { text: "Wasit Utama" },
  ],
  kirisanTemplateId: "3210",
  kirisanVariables: {
    referee_name: "Wasit Satu",
    event_name: "Final Sulsel",
    role_label: "Wasit Utama",
  },
};

function settingsClient(value: unknown) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { value }, error: null }),
        }),
      }),
    }),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("shared WhatsApp template delivery", () => {
  it("defaults an unset provider to Meta and rejects an invalid configured value", async () => {
    const metaClient = settingsClient(null);
    await expect(getActiveWhatsAppProvider(metaClient)).resolves.toBe("meta");
    await expect(getActiveWhatsAppProvider(settingsClient("other"))).rejects.toThrow(
      "WhatsApp provider configuration is invalid",
    );
  });

  it("sends the Indonesian completion template to Meta and returns its WAMID", async () => {
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "meta-test-token");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123456789");
    vi.stubEnv("WHATSAPP_API_VERSION", "v23.0");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ messages: [{ id: "wamid.completion-1" }] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendWhatsAppTemplate("meta", request);
    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(init.body));

    expect(result).toEqual({
      ok: true,
      provider: "meta",
      messageId: "wamid.completion-1",
      requestId: null,
    });
    expect(body.template).toEqual({
      name: "afp_sulsel_event_selesai_honor",
      language: { code: "id" },
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: "Wasit Satu" },
          { type: "text", text: "Final Sulsel" },
          { type: "text", text: "Wasit Utama" },
        ],
      }],
    });
  });

  it("sends named completion variables to Kirisan and returns both provider IDs", async () => {
    vi.stubEnv("KIRISAN_API_TOKEN", "kirisan-test-token");
    vi.stubEnv("KIRISAN_WHATSAPP_DEVICE_TOKEN", "device-test-token");
    vi.stubEnv("KIRISAN_API_BASE_URL", "https://api.kirisan.com/v1/send");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        status: true,
        channels: { waba: { status: true } },
        send: { id: 9876 },
        request_id: 5432,
      }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendWhatsAppTemplate("kirisan", request);
    const [url, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(init.body));

    expect(String(url)).toBe("https://api.kirisan.com/v1/send");
    expect(result).toEqual({
      ok: true,
      provider: "kirisan",
      messageId: "9876",
      requestId: "5432",
    });
    expect(body.target).toEqual({
      waba: "6281234567890",
      variables: request.kirisanVariables,
    });
    expect(body.content).toEqual({ waba: { template: 3210 } });
  });

  it("fails closed when Kirisan accepts a send without correlation IDs", async () => {
    vi.stubEnv("KIRISAN_API_TOKEN", "kirisan-test-token");
    vi.stubEnv("KIRISAN_WHATSAPP_DEVICE_TOKEN", "device-test-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: true, channels: { waba: { status: true } } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendWhatsAppTemplate("kirisan", request)).resolves.toMatchObject({
      ok: false,
      provider: "kirisan",
      errorCode: "WHATSAPP_DELIVERY_FAILED",
    });
  });

  it("records the selected provider and IDs through the completion RPC contract", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/server/edge/send-event-completion-notification.ts"),
      "utf8",
    );

    expect(source).toContain("getActiveWhatsAppProvider(supabase)");
    expect(source).toContain("p_provider: sendResult.provider");
    expect(source).toContain("p_provider_message_id: sendResult.messageId");
    expect(source).toContain("p_provider_request_id: sendResult.requestId");
    expect(source).toContain("KIRISAN_EVENT_COMPLETION_TEMPLATE_ID");
  });
});
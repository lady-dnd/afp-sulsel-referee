import { afterEach, describe, expect, it, vi } from "vitest";
import { sendWhatsAppTemplate, validateOneGateBaseUrl } from "@/server/edge/_shared/whatsapp-template-delivery";
import { toLedgerRequestId } from "@/server/edge/send-whatsapp";
import { buildAssignmentFallbackText } from "@/server/edge/notification-orchestrator";

const request = {
  phone: "6281234567890",
  metaTemplateName: "afp_sulsel_penugasan_wasit",
  metaTemplateLanguage: "id",
  metaParameters: [{ text: "Wasit Satu" }],
  onegateTemplateId: "template-yang-tidak-ada",
  onegateVariables: { referee_name: "Wasit Satu" },
  text: "Halo Wasit Satu",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("OneGate delivery resilience", () => {
  it("uses the official endpoint when the base URL is empty or only the API base", () => {
    for (const value of [undefined, "", "   ", "https://api.onegate.id/onegate", "https://api.onegate.id/onegate/v1/"]) {
      const result = validateOneGateBaseUrl(value);
      expect(result.ok && result.url.toString()).toBe("https://api.onegate.id/onegate/v1/messages/send");
    }
    expect(validateOneGateBaseUrl("https://api.onegate.com").ok).toBe(false);
  });

  it("sends the text version once when OneGate rejects the template", async () => {
    vi.stubEnv("ONEGATE_API_KEY", "og_dev_test-key");
    vi.stubEnv("ONEGATE_API_BASE_URL", "");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: false, error: "templateId tidak ditemukan" }), { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { message_id: "MSG-9", log_id: 9 } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendWhatsAppTemplate("onegate", request);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ to: "6281234567890", text: "Halo Wasit Satu" });
    expect(result).toEqual({ ok: true, provider: "onegate", messageId: "MSG-9", requestId: "9" });
  });

  it("does not retry when the API key is refused", async () => {
    vi.stubEnv("ONEGATE_API_KEY", "og_dev_wrong");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false }), { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendWhatsAppTemplate("onegate", request);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: false, errorCode: "WHATSAPP_DELIVERY_FAILED" });
  });

  it("never stores a zero ledger request id", () => {
    expect(toLedgerRequestId("1024")).toBe(1024);
    expect(toLedgerRequestId("0", () => 555)).toBe(555);
    expect(toLedgerRequestId(null, () => 777)).toBe(777);
  });

  it("builds a readable assignment message for the text fallback", () => {
    const text = buildAssignmentFallbackText(["Andi", "Wasit Utama", "Liga Pelajar", "15:00", "12 Des 2026", "GOR Sudiang", "Ditugaskan"]);
    expect(text).toContain("Halo Andi");
    expect(text).toContain("Wasit Utama");
    expect(text).toContain("GOR Sudiang");
  });
});

describe("recommendation approval text fallback", () => {
  it("fills the approved recommendation message for text delivery", async () => {
    const { buildEventRecommendationApprovalWhatsApp } = await import("@/lib/eventRecommendation");
    const message = buildEventRecommendationApprovalWhatsApp({
      applicantName: "SMA 1 Makassar",
      eventName: "Piala Pelajar",
      documentNumber: "001/AFP/2026",
      verificationUrl: "https://contoh.id/verify/abc",
    });
    expect(message.text).toContain("Halo SMA 1 Makassar");
    expect(message.text).toContain("001/AFP/2026");
    expect(message.text).not.toContain("{{");
  });
});

import { describe, expect, it } from "vitest";
import {
  isWhatsAppProvider,
  resolveWhatsAppProvider,
  WHATSAPP_PROVIDERS,
} from "@/lib/whatsappProvider";
import { APPROVED_WHATSAPP_PROVIDERS, validateSettingValue } from "@/lib/settingsValidation";

describe("WhatsApp provider contract", () => {
  it("accepts exactly meta and onegate", () => {
    expect(WHATSAPP_PROVIDERS).toEqual(["meta", "onegate"]);
    expect(APPROVED_WHATSAPP_PROVIDERS).toEqual(["meta", "onegate"]);
  });

  it("accepts only supported provider values", () => {
    expect(isWhatsAppProvider("meta")).toBe(true);
    expect(isWhatsAppProvider("onegate")).toBe(true);
    expect(isWhatsAppProvider("kirisan")).toBe(false);
    expect(isWhatsAppProvider("twilio")).toBe(false);
    expect(isWhatsAppProvider("fonnte")).toBe(false);
  });

  it("falls back foreign values to Meta", () => {
    expect(resolveWhatsAppProvider("onegate")).toBe("onegate");
    expect(resolveWhatsAppProvider("kirisan")).toBe("meta");
    expect(resolveWhatsAppProvider("twilio")).toBe("meta");
    expect(resolveWhatsAppProvider(undefined)).toBe("meta");
  });

  it("validates settings only for meta and onegate", () => {
    expect(validateSettingValue("whatsapp_provider", "meta")).toEqual({ ok: true, value: "meta" });
    expect(validateSettingValue("whatsapp_provider", "onegate")).toEqual({ ok: true, value: "onegate" });
    expect(validateSettingValue("whatsapp_provider", "kirisan").ok).toBe(false);
    expect(validateSettingValue("whatsapp_provider", "twilio").ok).toBe(false);
  });
});

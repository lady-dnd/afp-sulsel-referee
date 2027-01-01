import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { validateOneGateBaseUrl } from "@/server/edge/send-whatsapp";

const source = fs.readFileSync(path.join(process.cwd(), "src/server/edge/send-whatsapp.ts"), "utf8");
const sharedDeliverySource = fs.readFileSync(path.join(process.cwd(), "src/server/edge/_shared/whatsapp-template-delivery.ts"), "utf8");

describe("send-whatsapp security", () => {
  it("accepts only the exact OneGate send endpoint", () => {
    expect(validateOneGateBaseUrl("https://api.onegate.id/onegate/v1/messages/send").ok).toBe(true);
    expect(validateOneGateBaseUrl("https://api.onegate.id.evil.example/onegate/v1/messages/send").ok).toBe(false);
    expect(validateOneGateBaseUrl("https://evil.example/onegate/v1/messages/send").ok).toBe(false);
  });

  it("uses the OneGate API key header and server environment", () => {
    expect(source).toContain("sendWhatsAppTemplate");
    expect(source).not.toContain("fetch(");
    expect(sharedDeliverySource).toContain('"X-API-Key": apiKey');
    expect(sharedDeliverySource).toContain("process.env.ONEGATE_API_KEY");
    expect(sharedDeliverySource).toContain("process.env.ONEGATE_DEVICE_KEY");
  });

  it("does not retain the misspelled OneGate API key variable", () => {
    const testConfigSource = fs.readFileSync(path.join(process.cwd(), "src/server/edge/test-whatsapp-config.ts"), "utf8");
    const misspelledKey = ["ONEGAET", "API_KEY"].join("_");
    expect(sharedDeliverySource).not.toContain(misspelledKey);
    expect(testConfigSource).not.toContain(misspelledKey);
  });

  it("fails closed for unsupported providers", () => {
    expect(source).toContain("Provider WhatsApp tidak didukung");
    expect(source).toContain('activeProvider === "onegate"');
    expect(source).toContain('activeProvider !== "meta"');
  });

  it("keeps all credentials server-side", () => {
    const page = fs.readFileSync(path.join(process.cwd(), "src/routes/settings.tsx"), "utf8");
    expect(page).not.toContain("ONEGATE_API_KEY");
    expect(page).not.toContain("ONEGATE_DEVICE_KEY");
  });
});

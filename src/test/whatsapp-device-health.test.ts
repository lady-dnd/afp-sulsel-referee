import { describe, expect, it } from "vitest";
import { normalizeProviderStatus } from "@/server/edge/check-whatsapp-device";

describe("OneGate device health normalization", () => {
  it("marks a successful offline response as disconnected", () => {
    expect(normalizeProviderStatus({ status: "offline" }, 200)).toEqual({ status: "DISCONNECTED", connected: false });
  });

  it("marks successful connected responses correctly", () => {
    expect(normalizeProviderStatus({ data: { connection: "connected" } }, 200)).toEqual({ status: "CONNECTED", connected: true });
  });

  it("maps authentication failures to auth error", () => {
    expect(normalizeProviderStatus({ error: "invalid key" }, 401)).toEqual({ status: "AUTH_ERROR", connected: false });
  });

  it("keeps unknown provider payloads unknown", () => {
    expect(normalizeProviderStatus({ unexpected: true }, 200)).toEqual({ status: "UNKNOWN", connected: false });
  });
});

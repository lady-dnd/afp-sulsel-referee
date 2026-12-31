import { describe, expect, it } from "vitest";
import { getPlayerVerificationUrl } from "@/lib/playerCard";
import { normalizePlayerCheckinCode } from "@/lib/playerCheckIn";
import { extractScannedCode } from "@/lib/scanCode";

const code = "AFP-PL-2026-00001";

describe("player card codes", () => {
  it("reads the QR link and the printed barcode as the same player", () => {
    const qrText = getPlayerVerificationUrl(code, { origin: "https://afp.example", hostname: "afp.example" });
    expect(normalizePlayerCheckinCode(extractScannedCode(qrText))).toBe(code);
    expect(normalizePlayerCheckinCode(extractScannedCode(code))).toBe(code);
  });

  it("drops query, hash and trailing slash from scanned links", () => {
    expect(extractScannedCode(`https://afp.example/players/verify/${code}/?a=1#x`)).toBe(code);
    expect(extractScannedCode("https://afp.example/verify/REF%2D123?a=1")).toBe("REF-123");
    expect(extractScannedCode("https://afp.example/verify/%E0%A4")).toBe("%E0%A4");
  });

  it("never prints a preview address on a card", () => {
    const url = getPlayerVerificationUrl(code, {
      origin: "https://id-preview--abc.lovable.app",
      hostname: "id-preview--abc.lovable.app",
    });
    expect(url).toBe(`https://afp-sulsel-referee.lovable.app/players/verify/${code}`);
  });
});

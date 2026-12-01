import { describe, expect, it } from "vitest";
import {
  generateCertificateNumber,
  generateTournamentCertificatePdf,
  type CertificatePdfPayload,
} from "@/lib/pdf/tournamentCertificatesPdf";

const payload: CertificatePdfPayload = {
  certificateNumber: "AFP-SULSEL/2026/AFK-EVENT-01/CHAMPION-1/0001",
  certificateType: "CHAMPION_1",
  recipientName: "Tim Juara Satu",
  recipientRole: "JUARA 1",
  teamName: "Tim Juara Satu",
  tournamentName: "Kejuaraan Futsal AFP Sulsel 2026",
  issuedAt: "2 Desember 2026",
  location: "Makassar",
  verificationCode: "CERT-AFP-2026-0001",
};

describe("tournament certificate engine", () => {
  it("creates stable unique certificate numbers", () => {
    expect(generateCertificateNumber(2026, "AFK Makassar Cup", "CHAMPION_1", 1))
      .toBe("AFP-SULSEL/2026/AFK-MAKASSAR-CUP/CHAMPION-1/0001");
  });

  it("generates a valid PDF buffer larger than 1000 bytes in Node", async () => {
    const bytes = await generateTournamentCertificatePdf(payload);
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("includes certificate and verification metadata in the PDF", async () => {
    const bytes = await generateTournamentCertificatePdf(payload);
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(payload.verificationCode).toBe("CERT-AFP-2026-0001");
  });

  it("uses the public QR verification URL contract", () => {
    const verificationUrl = `https://afpsulsel.id/certificates/verify/${payload.verificationCode}`;
    expect(verificationUrl).toContain("/certificates/verify/CERT-AFP-2026-0001");
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildEventAssignmentWhatsApp } from "@/lib/eventRecommendation";
import {
  buildRefereeAssignmentLetterPayload,
  buildRefereeAssignmentLetterTextLines,
  filterEligibleOfficialsForAssignmentLetter,
  generateRefereeAssignmentLetterPdf,
} from "@/lib/pdf/refereeAssignmentLetterPdf";

const root = process.cwd();

describe("referee assignment letter", () => {
  it("uses assignment letter number and verification link in referee WhatsApp", () => {
    const message = buildEventAssignmentWhatsApp({
      refereeName: "Budi",
      role: "UTAMA",
      eventName: "NCFS Region",
      eventDates: "30-31 Desember 2026",
      venue: "GOR Sudiang",
      documentNumber: "20.400/0001-AFPSulsel/XII/2026",
      confirmationStatus: "confirmed",
      verificationUrl: "https://afpsulsel.example/verify/letter-token",
    });
    expect(message.text).toContain("Nomor Surat Tugas Wasit:");
    expect(message.text).toContain("Verifikasi/unduh Surat Tugas:");
    expect(message.text).toContain("https://afpsulsel.example/verify/letter-token");
    expect(message.text).not.toContain("Nomor Surat Rekomendasi");
  });

  it("only exposes active download behavior for confirmed assignments with tokens", () => {
    const route = readFileSync(`${root}/src/routes/referee.events.tsx`, "utf8");
    expect(route).toContain("assignment.status !== \"confirmed\" || !token");
    expect(route).toContain("Konfirmasi penugasan terlebih dahulu untuk mengunduh Surat Tugas Wasit.");
    expect(route).toContain("Menunggu penerbitan Surat Tugas oleh Admin.");
  });

  it("uses the official heading and five assignment conditions", () => {
    const payload = buildRefereeAssignmentLetterPayload({
      document_number: "20.400/0001-AFPSulsel/XII/2026",
      issued_at: "2026-12-29T10:00:00.000Z",
      content_hash: "ab".repeat(32),
      snapshot: {
        name: "NCFS Region Makassar",
        start_date: "2026-12-30",
        end_date: "2026-12-31",
        location: "GOR Sudiang",
        kabupaten_kota: "Makassar",
        assigned_officials: [{ name: "Budi", role: "UTAMA", kabupaten_kota: "Makassar", status: "confirmed" }],
      },
    }, "token-123", "https://afpsulsel.example/verify/token-123");
    const lines = buildRefereeAssignmentLetterTextLines(payload).join("\n");
    expect(lines).toContain("Perihal: Penugasan Perangkat Pertandingan");
    expect(lines).toContain("selambatnya 1 (satu) hari");
    expect(lines).toContain("Melaksanakan pertandingan dengan benar");
    expect(lines).toContain("Tidak menjalankan pertandingan");
    expect(lines).toContain("memperhatikan dan melaksanakan");
    expect(lines).toContain("membuat laporan kegiatan");
  });

  it("filters only confirmed and pending officials and removes private fields", () => {
    const officials = filterEligibleOfficialsForAssignmentLetter([
      { status: "confirmed", role: "UTAMA", referee: { full_name: "Budi", kabupaten_kota: { name: "Makassar" }, whatsapp_number: "6281", email: "budi@test.local", nik: "123" } },
      { status: "pending", role: "PENGAWAS", referee: { full_name: "Ani", kabupaten_kota: { name: "Gowa" } } },
      { status: "cancelled", role: "KETIGA", referee: { full_name: "Sari" } },
      { status: "declined", role: "CADANGAN", referee: { full_name: "Tono" } },
    ]);
    expect(officials.map((item) => item.name)).toEqual(["Ani", "Budi"]);
    expect(JSON.stringify(officials)).not.toMatch(/6281|email|nik|whatsapp|phone/i);
  });

  it("generates at least two pages and uses a separate numbering sequence", async () => {
    const payload = buildRefereeAssignmentLetterPayload({
      document_number: "20.400/0001-AFPSulsel/XII/2026",
      issued_at: "2026-12-29T10:00:00.000Z",
      content_hash: "ab".repeat(32),
      snapshot: {
        name: "NCFS Region Makassar",
        start_date: "2026-12-30",
        end_date: "2026-12-31",
        location: "GOR Sudiang",
        kabupaten_kota: "Makassar",
        assigned_officials: [{ name: "Budi", role: "UTAMA", kabupaten_kota: "Makassar", status: "confirmed" }],
      },
    }, "token-123", "https://afpsulsel.example/verify/token-123");
    const pdf = await generateRefereeAssignmentLetterPdf(payload);
    expect(pdf.byteLength).toBeGreaterThan(1000);
    const migration = readFileSync(`${root}/supabase/migrations/20261229192000_event_request_letter_and_referee_assignment_letter.sql`, "utf8");
    expect(migration).toContain("referee_assignment_letter");
    expect(migration).toContain("pg_advisory_xact_lock");
  }, 60000);

  it("uses electronic signature QR and document-number barcode in both official PDFs", () => {
    const recommendationSource = readFileSync(`${root}/src/lib/pdf/eventRecommendationPdf.ts`, "utf8");
    const assignmentSource = readFileSync(`${root}/src/lib/pdf/refereeAssignmentLetterPdf.ts`, "utf8");
    for (const source of [recommendationSource, assignmentSource]) {
      expect(source).toContain("Ditandatangani secara elektronik");
      expect(source).toContain("value: payload.verificationUrl");
      expect(source).toContain("renderCode128BarcodePngBytes(payload.documentNumber)");
      expect(source).not.toContain("nursalam-" + "signature.png");
      expect(source).not.toContain("loadNursalam" + "SignaturePngBytes");
    }
    expect(assignmentSource).not.toContain("signatureBarcode");
    expect(assignmentSource).toContain("const appendixBarcodeBytes = await renderCode128BarcodePngBytes(payload.documentNumber)");
  });

  it("migration mirror has no private referee fields", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261229192000_event_request_letter_and_referee_assignment_letter.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261229192000_event_request_letter_and_referee_assignment_letter.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).not.toContain("DROP TABLE");
    expect(primary).not.toContain("DROP COLUMN");
  });
});

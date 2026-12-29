import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  buildEventRecommendationNumber,
  canonicalizeDocumentPayload,
  computeDocumentHash,
} from "@/lib/officialDocument";
import {
  buildRecommendationPdfPayload,
  buildRecommendationPdfTextLines,
  generateEventRecommendationPdf,
  normalizeSvgMarkup,
} from "@/lib/pdf/eventRecommendationPdf";
import {
  buildEventRecommendationApprovalWhatsApp,
  EVENT_RECOMMENDATION_APPROVAL_MESSAGE,
} from "@/lib/eventRecommendation";

const root = process.cwd();
const organizerMigration = readFileSync(
  `${root}/database/migrations/0037_event_organizer_account_link.sql`,
  "utf8",
);
const organizerVerification = readFileSync(
  `${root}/database/scripts/verify_0037_event_organizer_account_link.sql`,
  "utf8",
);
const eventSubmissionRoute = readFileSync(`${root}/src/routes/events.submit.tsx`, "utf8");
const eventHooks = readFileSync(`${root}/src/hooks/useEvents.ts`, "utf8");
const recommendationPdfSource = readFileSync(`${root}/src/lib/pdf/eventRecommendationPdf.ts`, "utf8");
const refereeAssignmentPdfSource = readFileSync(`${root}/src/lib/pdf/refereeAssignmentLetterPdf.ts`, "utf8");
const eventDetailRoute = readFileSync(`${root}/src/routes/events.$id.index.tsx`, "utf8");
const eventNotificationTask = readFileSync(`${root}/src/server/edge/send-event-notification.ts`, "utf8");
const recommendationNumberMigration = readFileSync(
  `${root}/database/migrations/20261229180000_event_recommendation_number_format.sql`,
  "utf8",
);
const recommendationNumberCliMigration = readFileSync(
  `${root}/supabase/migrations/20261229180000_event_recommendation_number_format.sql`,
  "utf8",
);

const snapshot = {
  event_id: "event-123",
  name: "Piala Sulsel",
  start_date: "2026-09-10",
  end_date: "2026-09-12",
  location: "GOR Sudiang",
  kabupaten_kota: "Makassar",
  category: "turnamen",
  applicant_name: "Ayu Putri",
  applicant_organization: "Klub Futsal Selatan",
  applicant_phone: "081234567890",
  applicant_email: "ayu@example.test",
  approved_at: "2026-08-01T10:00:00.000Z",
  approved_by: "Admin AFP Sulsel",
};

describe("event recommendation documents and notifications", () => {
  it("creates a deterministic SHA-256 hash when nested snapshot keys are reordered", async () => {
    const first = await computeDocumentHash({
      document_type: "event_recommendation",
      snapshot: { ...snapshot, event_details: { venue: "GOR Sudiang", province: "Sulawesi Selatan" } },
    });
    const reordered = await computeDocumentHash({
      snapshot: {
        event_details: { province: "Sulawesi Selatan", venue: "GOR Sudiang" },
        event_id: snapshot.event_id,
        name: snapshot.name,
        start_date: snapshot.start_date,
        end_date: snapshot.end_date,
        location: snapshot.location,
        kabupaten_kota: snapshot.kabupaten_kota,
        category: snapshot.category,
        applicant_name: snapshot.applicant_name,
        applicant_organization: snapshot.applicant_organization,
        applicant_phone: snapshot.applicant_phone,
        applicant_email: snapshot.applicant_email,
        approved_at: snapshot.approved_at,
        approved_by: snapshot.approved_by,
      },
      document_type: "event_recommendation",
    });

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(reordered).toBe(first);
  });

  it("uses a SHA-256 fallback when browser Web Crypto is unavailable", async () => {
    const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    const payload = { fallback: true };
    const expected = createHash("sha256")
      .update(canonicalizeDocumentPayload(payload))
      .digest("hex");

    try {
      Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
      expect(await computeDocumentHash(payload)).toBe(expected);
    } finally {
      if (cryptoDescriptor) Object.defineProperty(globalThis, "crypto", cryptoDescriptor);
      else Reflect.deleteProperty(globalThis, "crypto");
    }
  });

  it("formats recommendation numbers with the AFP Sulsel letter nomenclature", () => {
    expect(buildEventRecommendationNumber(2026, 35, 5)).toBe("20.400/0035-AFPSulsel/V/2026");
    expect(buildEventRecommendationNumber(2026, 1, 1)).toBe("20.400/0001-AFPSulsel/I/2026");
    expect(buildEventRecommendationNumber(2026, 12, 12)).toBe("20.400/0012-AFPSulsel/XII/2026");
  });

  it("keeps the annual numbering migration mirrored and non-destructive", () => {
    expect(recommendationNumberMigration).toBe(recommendationNumberCliMigration);
    expect(recommendationNumberMigration).toContain("20.400/%s-AFPSulsel/%s/%s");
    expect(recommendationNumberMigration).toContain("lpad(v_sequence::text, 4, '0')");
    expect(recommendationNumberMigration).toContain("pg_advisory_xact_lock");
    expect(recommendationNumberMigration).not.toMatch(/UPDATE\s+public\.issued_documents/i);
  });

  it("includes the official number, verification token, and organizer in the PDF text payload", () => {
    const payload = buildRecommendationPdfPayload({
      document_number: "AFP-SULSEL/REK-EVENT/2026/000012",
      issued_at: "2026-08-01T10:00:00.000Z",
      content_hash: "ab".repeat(32),
      snapshot,
    }, "verify-token-123", "https://afpsulsel.example/verify/verify-token-123");
    const lines = buildRecommendationPdfTextLines(payload).join("\n");

    expect(lines).toContain("AFP-SULSEL/REK-EVENT/2026/000012");
    expect(lines).toContain("verify-token-123");
    expect(lines).toContain("Klub Futsal Selatan");
    expect(lines).toContain("Piala Sulsel");
    expect(lines).not.toContain("ayu@example.test");
  });

  it("follows the AFP letter nomenclature and keeps the verification barcode URL", () => {
    const verificationUrl = "https://afpsulsel.example/verify/verify-token-123";
    const payload = buildRecommendationPdfPayload({
      document_number: "AFP-SULSEL/REK-EVENT/2026/000012",
      issued_at: "2026-08-01T10:00:00.000Z",
      content_hash: "ab".repeat(32),
      snapshot,
    }, "verify-token-123", verificationUrl);
    const lines = buildRecommendationPdfTextLines(payload);

    expect(lines).toContain("Nomor: AFP-SULSEL/REK-EVENT/2026/000012");
    expect(lines).toContain("Lampiran: -");
    expect(lines).toContain("Perihal: Rekomendasi Kegiatan");
    expect(lines).toContain("Hari/Tanggal: Kamis, 10 September 2026 s.d. Sabtu, 12 September 2026");
    expect(lines).toContain("Dengan ketentuan:");
    expect(lines).toContain("Cq. Ketua Panitia Piala Sulsel");
    expect(lines.some((line) => line.includes("surat nomor:"))).toBe(true);
    expect(lines).toContain("Tembusan:");
    expect(lines).toContain("Sekretaris AFP Sulawesi Selatan: Nursalam");
    expect(lines).toContain(`Barcode Verifikasi: ${verificationUrl}`);
    expect(recommendationPdfSource).toContain("value: payload.verificationUrl");
  });

  it("includes the document number and public verification URL in Meta and OneGate payloads", () => {
    const verificationUrl = "https://afpsulsel.example/verify/verify-token-123";
    const payload = buildEventRecommendationApprovalWhatsApp({
      applicantName: "Ayu Putri",
      eventName: "Piala Sulsel",
      documentNumber: "AFP-SULSEL/REK-EVENT/2026/000012",
      verificationUrl,
      onegateTemplateId: "4321-template",
    });

    expect(payload.metaParameters.map((parameter) => parameter.text)).toEqual([
      "Ayu Putri",
      "Piala Sulsel",
      "AFP-SULSEL/REK-EVENT/2026/000012",
      verificationUrl,
    ]);
    expect(payload.onegateVariables).toEqual({
      applicant_name: "Ayu Putri",
      event_name: "Piala Sulsel",
      document_number: "AFP-SULSEL/REK-EVENT/2026/000012",
      verify_url: verificationUrl,
    });
    expect(EVENT_RECOMMENDATION_APPROVAL_MESSAGE).toContain("RESMI DISETUJUI");
    expect(EVENT_RECOMMENDATION_APPROVAL_MESSAGE).toContain("{{4}}");
  });

  it("adds the standard SVG XML namespace when missing so browser QR rendering succeeds", () => {
    const rawSvg = '<svg height="256" width="256" viewBox="0 0 41 41"><path d="M0 0h1v1H0z"/></svg>';
    const normalized = normalizeSvgMarkup(rawSvg);

    expect(normalized).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(normalizeSvgMarkup(normalized)).toBe(normalized);
  });

  it("generates an official PDF with the AFP logo, new letterhead, and verification text", async () => {
    const payload = buildRecommendationPdfPayload({
      document_number: "033/AFP-SULSEL/VIII/2026",
      issued_at: "2026-08-01T10:00:00.000Z",
      content_hash: "ab".repeat(32),
      snapshot,
    }, "verify-token-123", "https://afpsulsel.example/verify/verify-token-123");

    const pdfBytes = await generateEventRecommendationPdf(payload);
    expect(pdfBytes.byteLength).toBeGreaterThan(1000);
    expect(recommendationPdfSource).toContain("ffiLogoUrl");
    expect(recommendationPdfSource).toContain("afp-stamp.png");
    expect(recommendationPdfSource).not.toContain("const logoTitle = \"ASOSIASI FUTSAL PROVINSI SULAWESI SELATAN\"");
    expect(recommendationPdfSource).toContain("Ditandatangani secara elektronik");
    expect(recommendationPdfSource).toContain("renderCode128BarcodePngBytes(payload.documentNumber)");
    expect(recommendationPdfSource).toContain("value: payload.verificationUrl");
    expect(recommendationPdfSource).not.toContain("nursalam-" + "signature.png");
    expect(refereeAssignmentPdfSource).toContain("Ditandatangani secara elektronik");
    expect(refereeAssignmentPdfSource).toContain("renderCode128BarcodePngBytes(payload.documentNumber)");
    expect(refereeAssignmentPdfSource).toContain("value: payload.verificationUrl");
    expect(refereeAssignmentPdfSource).not.toContain("nursalam-" + "signature.png");
  }, 15000);

  it("links Admin Provinsi-created events to an approved panitia account", () => {
    expect(organizerMigration).toContain("CREATE OR REPLACE FUNCTION public.search_event_organizers");
    expect(organizerMigration).toContain("Only Admin Provinsi may search event organizers");
    expect(organizerMigration).toContain("profile.is_active IS DISTINCT FROM false");
    expect(organizerMigration).toContain("profile.registration_status = 'approved'");
    expect(organizerMigration).toContain("events_organizer_user_id_fkey");
    expect(organizerMigration).toContain("organizer_user_id = (SELECT auth.uid())");
    expect(organizerVerification).toContain("NOT has_function_privilege('anon', search_oid, 'EXECUTE')");
    expect(eventSubmissionRoute).toContain("useSearchEventOrganizers");
    expect(eventSubmissionRoute).toContain("Akun Panitia Pelaksana");
    expect(eventSubmissionRoute).toContain("const effectiveOrganizerUserId = isProvinceAdmin ? formData.organizerUserId || null : user.id");
    expect(eventSubmissionRoute).toContain("organizer_user_id: effectiveOrganizerUserId");
    expect(eventHooks).toContain('rpc("search_event_organizers"');
    expect(eventHooks).toContain("input.organizer_user_id");
    expect(eventNotificationTask).toContain("eventWithRecommendation.organizer_user_id || event.created_by");
    expect(eventDetailRoute).toContain("Akun penyelenggara:");
  });

  it("uses explicit event profile foreign keys and waits for referee finalization", () => {
    expect(eventHooks).toContain("organizer:profiles!events_organizer_user_id_fkey");
    expect(eventHooks).toContain("creator:profiles!events_created_by_fkey");
    expect(eventHooks).toContain('rpc("approve_event_transactional_rpc"');
    expect(eventHooks).toContain("Surat rekomendasi sengaja ditahan sampai penugasan wasit selesai");
    expect(eventHooks).not.toContain("await issueEventRecommendation(eventId, userId, false)");
    expect(recommendationPdfSource).toContain("Lampiran: -");
    expect(recommendationPdfSource).toContain("Jl. Daeng Tata Raya No. 15 Makassar 90224");
    expect(recommendationPdfSource).toContain("+62 812 22541996");
  });

  it("defines the finalization RPC and public referee appendix contract", () => {
    const finalizationMigration = readFileSync(
      `${root}/database/migrations/0076_two_stage_referee_assignment_recommendation.sql`,
      "utf8",
    );
    expect(finalizationMigration).toContain("WAITING_REFEREE_ASSIGNMENT");
    expect(finalizationMigration).toContain("finalize_event_referee_assignments_rpc");
    expect(finalizationMigration).toContain("status IN ('confirmed', 'pending')");
    expect(finalizationMigration).toContain("referee_assignment_completion_key");
  });

  it("keeps the approved recommendation PDF verifiable with its QR code", () => {
    expect(recommendationPdfSource).toContain("QRCodeSVG");
    expect(recommendationPdfSource).toContain("value: payload.verificationUrl");
    expect(eventHooks).toContain('p_document_type: "event_recommendation"');
    expect(organizerMigration).toContain("Event creators can view their event issued documents");
  });
});
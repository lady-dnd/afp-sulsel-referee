import { describe, expect, it } from "vitest";
import {
  buildEventRecommendationNumber,
  computeDocumentHash,
} from "@/lib/officialDocument";
import {
  buildRecommendationPdfPayload,
  buildRecommendationPdfTextLines,
  normalizeSvgMarkup,
} from "@/lib/pdf/eventRecommendationPdf";
import {
  buildEventRecommendationApprovalWhatsApp,
  EVENT_RECOMMENDATION_APPROVAL_MESSAGE,
} from "@/lib/eventRecommendation";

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

  it("formats recommendation numbers with the AFP Sulsel registry prefix", () => {
    expect(buildEventRecommendationNumber(2026, 12)).toBe("AFP-SULSEL/REK-EVENT/2026/000012");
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

  it("includes the document number and public verification URL in Meta and Kirisan payloads", () => {
    const verificationUrl = "https://afpsulsel.example/verify/verify-token-123";
    const payload = buildEventRecommendationApprovalWhatsApp({
      applicantName: "Ayu Putri",
      eventName: "Piala Sulsel",
      documentNumber: "AFP-SULSEL/REK-EVENT/2026/000012",
      verificationUrl,
      kirisanTemplateId: "4321",
    });

    expect(payload.metaParameters.map((parameter) => parameter.text)).toEqual([
      "Ayu Putri",
      "Piala Sulsel",
      "AFP-SULSEL/REK-EVENT/2026/000012",
      verificationUrl,
    ]);
    expect(payload.kirisanVariables).toEqual({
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
});
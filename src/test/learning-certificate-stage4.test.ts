import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("learning certificate and compliance stage 4", () => {
  it("provides mirrored certificate and compliance migration", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230050000_add_learning_certificates_compliance_stage4.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230050000_add_learning_certificates_compliance_stage4.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).toContain("CREATE TABLE IF NOT EXISTS public.learning_course_certificates");
    expect(primary).toContain("issue_learning_course_certificate_rpc");
    expect(primary).toContain("learning_cpd_compliance_rpc");
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("uses official QR verification and public-safe certificate payload", () => {
    const pdfSource = readFileSync(`${root}/src/lib/pdf/learningCertificatePdf.ts`, "utf8");
    const hookSource = readFileSync(`${root}/src/hooks/useLearningCertificates.ts`, "utf8");
    expect(pdfSource).toContain("payload.verificationUrl");
    expect(pdfSource).toContain("Ditandatangani secara elektronik");
    expect(pdfSource).not.toContain("whatsappNumber");
    expect(pdfSource).not.toContain("recipientNik");
    expect(pdfSource).not.toContain("recipientEmail");
    expect(hookSource).toContain("p_content_hash");
  });

  it("shows CPD summary on referee dashboard and AFK report on admin page", () => {
    const referee = readFileSync(`${root}/src/routes/referee.index.tsx`, "utf8");
    const admin = readFileSync(`${root}/src/routes/admin.cpd.tsx`, "utf8");
    expect(referee).toContain("CPD tahun berjalan");
    expect(admin).toContain("Laporan Kepatuhan CPD per AFK");
    const publicVerification = readFileSync(`${root}/src/routes/verify.$code.tsx`, "utf8");
    expect(publicVerification).toContain("learning_course_certificate");
    expect(publicVerification).toContain("SERTIFIKAT KURSUS RESMI TERVERIFIKASI");
  });
});

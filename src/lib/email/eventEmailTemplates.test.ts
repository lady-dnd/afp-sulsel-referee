import { describe, expect, it } from "vitest";
import {
  escapeEmailHtml,
  safeHref,
  renderButton,
  buildEventSubmissionEmail,
  buildEventApprovalEmail,
  buildAssignmentFinalizedAssociationEmail,
  buildEventRejectionEmail,
} from "./eventEmailTemplates";

describe("AFP Sulsel event email templates", () => {
  it("escapes HTML and text symbols", () => {
    expect(escapeEmailHtml(`<script>alert("x")</script> & 'test'`)).toBe("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;test&#39;");
  });

  it("allows only HTTP(S) links in buttons", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,<script>x</script>")).toBeNull();
    expect(safeHref("https://afpsulsel.test/verify/token")).toBe("https://afpsulsel.test/verify/token");

    expect(renderButton("Berbahaya", "javascript:alert(1)")).not.toContain("<a href=");
    expect(renderButton("Data", "data:text/html,test")).not.toContain("<a href=");
    expect(renderButton("Valid", "https://afpsulsel.test/verify/token")).toContain("<a href=\"https://afpsulsel.test/verify/token\"");
  });

  it("renders submission email safely", () => {
    const dangerousName = `<img src=x onerror=alert(1)>`;
    const result = buildEventSubmissionEmail({
      eventName: dangerousName,
      organizerName: "Panitia & Komunitas",
      category: "Futsal",
      reviewUrl: "https://afpsulsel.test/events/review",
    });

    expect(result.subject).toContain(dangerousName);
    expect(result.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(result.html).not.toContain("<img src=x onerror=alert(1)");
    expect(result.html).toContain("Surat Pengajuan Pemohon");
  });

  it("renders approval recommendation number and waiting state", () => {
    const waiting = buildEventApprovalEmail({
      eventName: "Turnamen Sulsel",
      organizerName: "Panitia",
      waitingRefereeAssignment: true,
    });
    expect(waiting.html).toContain("menunggu penugasan wasit");

    const issued = buildEventApprovalEmail({
      eventName: "Turnamen Sulsel",
      organizerName: "Panitia",
      recommendationNumber: "AFP-SULSEL/REK-EVENT/2027/0001",
      verificationUrl: "https://afpsulsel.test/verify/recommendation",
      waitingRefereeAssignment: false,
    });
    expect(issued.html).toContain("AFP-SULSEL/REK-EVENT/2027/0001");
    expect(issued.html).toContain("Lihat &amp; Verifikasi Surat Rekomendasi");
    expect(issued.html).toContain("https://afpsulsel.test/verify/recommendation");
  });

  it("renders finalization documents, statuses, and empty referees safely", () => {
    const result = buildAssignmentFinalizedAssociationEmail({
      eventName: "NCFS Region",
      organizerName: "Panitia <Utama>",
      recommendationNumber: "AFP-SULSEL/REK-EVENT/2027/0002",
      assignmentLetterNumber: "20.400/0002-AFPSulsel/I/2027",
      referees: [
        { name: "Budi", roleLabel: "Wasit 1", status: "confirmed" },
        { name: "Andi", roleLabel: "Wasit 2", status: "pending" },
      ],
      verificationUrl: "https://afpsulsel.test/verify/letter",
    });

    expect(result.html).toContain("AFP-SULSEL/REK-EVENT/2027/0002");
    expect(result.html).toContain("20.400/0002-AFPSulsel/I/2027");
    expect(result.html).toContain("Terkonfirmasi");
    expect(result.html).toContain("Menunggu Konfirmasi");
    expect(result.html).toContain("2 PDF");

    const empty = buildAssignmentFinalizedAssociationEmail({
      eventName: "Event Tanpa Wasit",
      organizerName: "Panitia",
      referees: [],
    });
    expect(empty.html).toContain("Belum ada daftar wasit yang tercatat.");
  });

  it("escapes rejection reasons", () => {
    const result = buildEventRejectionEmail({
      eventName: "Turnamen & Festival",
      organizerName: "Panitia \"Utama\"",
      rejectionReason: `<script>alert("ditolak")</script> & <b>dokumen</b>`,
      dashboardUrl: "https://afpsulsel.test/events",
    });

    expect(result.html).toContain("&lt;script&gt;alert(&quot;ditolak&quot;)&lt;/script&gt; &amp; &lt;b&gt;dokumen&lt;/b&gt;");
    expect(result.html).not.toContain("<script>alert(\"ditolak\")</script>");
  });
});

export interface RenderEmailShellOptions {
  preheader?: string;
  title: string;
  bodyHtml: string;
  accent?: "green" | "amber" | "red";
}

export interface EventSubmissionEmailInput {
  eventName: string;
  organizerName: string;
  category?: string;
  kabupatenKota?: string;
  dateRange?: string;
  venue?: string;
  applicationLetterNumber?: string;
  attachmentNote?: string;
  reviewUrl?: string;
}

export interface EventApprovalEmailInput {
  eventName: string;
  organizerName: string;
  recommendationNumber?: string;
  dateRange?: string;
  venue?: string;
  approvalNotes?: string;
  waitingRefereeAssignment?: boolean;
  verificationUrl?: string;
}

export interface AssignmentFinalizedAssociationEmailInput {
  eventName: string;
  organizerName: string;
  kabupatenKota?: string;
  dateRange?: string;
  venue?: string;
  recommendationNumber?: string;
  assignmentLetterNumber?: string;
  referees: Array<{ name: string; roleLabel?: string; status: "confirmed" | "pending" | string }>;
  verificationUrl?: string;
}

export interface EventRejectionEmailInput {
  eventName: string;
  organizerName: string;
  rejectionReason?: string;
  dashboardUrl?: string;
}

export function escapeEmailHtml(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeHref(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function renderInfoTable(rows: Array<{ label: string; value: string }>): string {
  const rendered = rows
    .filter((row) => String(row.value ?? "").trim())
    .map((row) => `
      <tr>
        <td width="34%" style="border-bottom:1px solid #e5e7eb;padding:11px 12px;font-size:14px;color:#4b5563;font-weight:bold;vertical-align:top">${escapeEmailHtml(row.label)}</td>
        <td style="border-bottom:1px solid #e5e7eb;padding:11px 12px;font-size:14px;color:#1f2937;line-height:1.5">${escapeEmailHtml(row.value)}</td>
      </tr>`)
    .join("");

  if (!rendered) return "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">${rendered}</table>`;
}

export function renderNoticeBox(text: string, tone: "info" | "success" | "warning" | "danger"): string {
  const tones = {
    info: { background: "#eff6ff", border: "#2563eb", color: "#1e3a5f" },
    success: { background: "#ecfdf3", border: "#198754", color: "#14532d" },
    warning: { background: "#fffbeb", border: "#d97706", color: "#78350f" },
    danger: { background: "#fff5f5", border: "#842029", color: "#842029" },
  };
  const style = tones[tone];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0"><tr><td style="background:${style.background};border-left:4px solid ${style.border};padding:14px 16px;font-size:14px;line-height:1.55;color:${style.color}">${escapeEmailHtml(text)}</td></tr></table>`;
}

export function renderButton(label: string, href?: string | null): string {
  const validHref = safeHref(href);
  if (!validHref) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:18px"><tr><td style="background:#0f5132;border-radius:6px"><a href="${escapeEmailHtml(validHref)}" style="display:inline-block;padding:12px 20px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:bold">${escapeEmailHtml(label)}</a></td></tr></table>`;
}

export function renderEmailShell(options: RenderEmailShellOptions): string {
  const accent = options.accent === "amber" ? "#b45309" : options.accent === "red" ? "#842029" : "#0f5132";
  const preheader = escapeEmailHtml(options.preheader ?? options.title);
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeEmailHtml(options.title)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;width:100%">
    <tr><td align="center" style="padding:24px 12px">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;border-collapse:collapse;background:#ffffff">
        <tr><td style="background:${accent};padding:22px 24px;color:#ffffff">
          <div style="font-size:12px;font-weight:bold;letter-spacing:0;text-transform:uppercase">Asosiasi Futsal Provinsi Sulawesi Selatan</div>
          <div style="font-size:22px;font-weight:bold;margin-top:7px;line-height:1.3">${escapeEmailHtml(options.title)}</div>
        </td></tr>
        <tr><td style="padding:24px">${options.bodyHtml}</td></tr>
        <tr><td style="background:#f8faf8;border-top:1px solid #d1d5db;padding:18px 24px;text-align:center;font-size:12px;color:#6b7280;line-height:1.6">
          Email ini dikirim otomatis oleh Sistem Manajemen Wasit AFP Sulsel.<br>
          Asosiasi Futsal Provinsi Sulawesi Selatan
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function buildEventSubmissionEmail(input: EventSubmissionEmailInput): { subject: string; html: string } {
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6">Pengajuan event baru telah diterima dan memerlukan tinjauan Asosiasi.</p>
    ${renderInfoTable([
      { label: "Nama Event", value: input.eventName },
      { label: "Diajukan oleh", value: input.organizerName },
      { label: "Kategori", value: input.category ?? "" },
      { label: "Kabupaten/Kota", value: input.kabupatenKota ?? "" },
      { label: "Tanggal", value: input.dateRange ?? "" },
      { label: "Lokasi", value: input.venue ?? "" },
      { label: "Nomor Surat Pengajuan", value: input.applicationLetterNumber ?? "" },
    ])}
    ${renderNoticeBox(input.attachmentNote?.trim() || "Surat Pengajuan Pemohon dilampirkan pada email ini apabila tersedia.", "info")}
    ${renderButton("Tinjau Pengajuan", input.reviewUrl)}`;

  return {
    subject: `[Pengajuan Event] ${String(input.eventName ?? "")}`,
    html: renderEmailShell({ preheader: `Pengajuan baru: ${input.eventName}`, title: "Pengajuan Event Baru", bodyHtml }),
  };
}

export function buildEventApprovalEmail(input: EventApprovalEmailInput): { subject: string; html: string } {
  const waiting = input.waitingRefereeAssignment === true;
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6">Halo <strong>${escapeEmailHtml(input.organizerName)}</strong>, pengajuan event <strong>${escapeEmailHtml(input.eventName)}</strong> telah resmi disetujui oleh AFP Sulawesi Selatan.</p>
    ${waiting ? renderNoticeBox("Event telah disetujui, namun masih menunggu penugasan wasit. Setelah penugasan selesai, pembaruan surat rekomendasi beserta daftar wasit akan diteruskan sesuai alur resmi.", "warning") : ""}
    ${renderInfoTable([
      { label: "Nama Event", value: input.eventName },
      { label: "Pemohon", value: input.organizerName },
      { label: "Nomor Surat Rekomendasi", value: input.recommendationNumber ?? "" },
      { label: "Tanggal", value: input.dateRange ?? "" },
      { label: "Lokasi", value: input.venue ?? "" },
    ])}
    ${input.recommendationNumber?.trim() ? renderNoticeBox(`Surat Rekomendasi Resmi telah diterbitkan dengan nomor ${input.recommendationNumber}.`, "success") : ""}
    ${input.approvalNotes?.trim() ? renderNoticeBox(`Catatan Admin: ${input.approvalNotes}`, "info") : ""}
    ${renderButton("Lihat & Verifikasi Surat Rekomendasi", input.verificationUrl)}`;

  return {
    subject: waiting ? `[Disetujui - Menunggu Penugasan Wasit] ${input.eventName}` : `[Surat Rekomendasi Terbit] ${input.eventName}`,
    html: renderEmailShell({ preheader: waiting ? `Event disetujui, menunggu penugasan: ${input.eventName}` : `Surat Rekomendasi terbit: ${input.eventName}`, title: waiting ? "Event Disetujui · Menunggu Penugasan Wasit" : "Surat Rekomendasi Telah Terbit", bodyHtml, accent: waiting ? "amber" : "green" }),
  };
}

export function buildAssignmentFinalizedAssociationEmail(input: AssignmentFinalizedAssociationEmailInput): { subject: string; html: string } {
  const statusBadge = (status: string) => status === "confirmed"
    ? `<span style="display:inline-block;background:#d1fae5;color:#065f46;padding:4px 8px;border-radius:12px;font-size:12px;font-weight:bold">Terkonfirmasi</span>`
    : `<span style="display:inline-block;background:#fef3c7;color:#92400e;padding:4px 8px;border-radius:12px;font-size:12px;font-weight:bold">Menunggu Konfirmasi</span>`;

  const refereeRows = input.referees.length
    ? input.referees.map((referee, index) => `
      <tr>
        <td style="border-bottom:1px solid #e5e7eb;padding:10px 8px;font-size:13px;color:#374151">${index + 1}</td>
        <td style="border-bottom:1px solid #e5e7eb;padding:10px 8px;font-size:13px;color:#111827">${escapeEmailHtml(referee.name)}</td>
        <td style="border-bottom:1px solid #e5e7eb;padding:10px 8px;font-size:13px;color:#374151">${escapeEmailHtml(referee.roleLabel ?? "")}</td>
        <td style="border-bottom:1px solid #e5e7eb;padding:10px 8px;font-size:13px">${statusBadge(referee.status)}</td>
      </tr>`).join("")
    : `<tr><td colspan="4" style="padding:14px;font-size:14px;color:#6b7280">Belum ada daftar wasit yang tercatat.</td></tr>`;

  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6">Penugasan wasit untuk event <strong>${escapeEmailHtml(input.eventName)}</strong> telah selesai diproses.</p>
    ${renderInfoTable([
      { label: "Nama Event", value: input.eventName },
      { label: "Penyelenggara", value: input.organizerName },
      { label: "Kabupaten/Kota", value: input.kabupatenKota ?? "" },
      { label: "Tanggal", value: input.dateRange ?? "" },
      { label: "Lokasi", value: input.venue ?? "" },
      { label: "Surat Rekomendasi", value: input.recommendationNumber ?? "" },
      { label: "Surat Tugas Wasit", value: input.assignmentLetterNumber ?? "" },
    ])}
    ${renderNoticeBox("Lampiran email berisi 2 PDF: Surat Rekomendasi terbaru beserta daftar wasit dan Surat Tugas Wasit.", "success")}
    <h2 style="margin:20px 0 8px;font-size:16px;color:#1f2937">Daftar Wasit</h2>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e5e7eb">
      <tr style="background:#f8faf8">
        <td style="border-bottom:1px solid #e5e7eb;padding:9px 8px;font-size:12px;font-weight:bold;color:#4b5563">No</td>
        <td style="border-bottom:1px solid #e5e7eb;padding:9px 8px;font-size:12px;font-weight:bold;color:#4b5563">Nama</td>
        <td style="border-bottom:1px solid #e5e7eb;padding:9px 8px;font-size:12px;font-weight:bold;color:#4b5563">Peran</td>
        <td style="border-bottom:1px solid #e5e7eb;padding:9px 8px;font-size:12px;font-weight:bold;color:#4b5563">Status</td>
      </tr>
      ${refereeRows}
    </table>
    ${renderButton("Lihat & Verifikasi Dokumen", input.verificationUrl)}`;

  return {
    subject: `[Penugasan Selesai] ${input.eventName}`,
    html: renderEmailShell({ preheader: `Penugasan selesai: ${input.eventName}`, title: "Penugasan Wasit Telah Selesai", bodyHtml }),
  };
}

export function buildEventRejectionEmail(input: EventRejectionEmailInput): { subject: string; html: string } {
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6">Halo <strong>${escapeEmailHtml(input.organizerName)}</strong>, pengajuan event <strong>${escapeEmailHtml(input.eventName)}</strong> belum dapat disetujui.</p>
    ${renderNoticeBox(`Alasan penolakan: ${input.rejectionReason?.trim() || "Tidak ada alasan yang diberikan."}`, "danger")}
    ${renderButton("Kembali ke Dashboard / Pengajuan", input.dashboardUrl)}`;

  return {
    subject: `[Event Ditolak] ${input.eventName}`,
    html: renderEmailShell({ preheader: `Pengajuan ditolak: ${input.eventName}`, title: "Pengajuan Event Ditolak", bodyHtml, accent: "red" }),
  };
}

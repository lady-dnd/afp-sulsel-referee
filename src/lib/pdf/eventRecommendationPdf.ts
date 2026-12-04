import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { PDFDocument, PageSizes, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import ffiLogoUrl from "@/assets/ffi-logo.png";
import afpStampUrl from "@/assets/afp-stamp.png";

export interface RecommendationPdfPayload {
  documentNumber: string;
  verificationToken: string;
  verificationUrl: string;
  issuedAt: string;
  contentHash: string;
  eventName: string;
  eventDates: string;
  eventLocation: string;
  kabupatenKotaName: string;
  category: string;
  applicantName: string;
  applicantOrganization: string;
  applicantPhone?: string | null;
  approverName: string;
}

export interface VerifiedRecommendationDocument {
  document_number: string;
  issued_at: string;
  content_hash: string;
  snapshot?: unknown;
}

const PAGE_MARGIN = 50;
const BLACK = rgb(0, 0, 0);
const DARK_GRAY = rgb(0.2, 0.2, 0.2);
const ASSOCIATION_BLUE = rgb(0.08, 0.28, 0.58);

export async function loadStampPngBytes(): Promise<Uint8Array | null> {
  if (typeof process !== "undefined" && process.versions?.node) {
    try {
      const { readFileSync } = await import("node:fs");
      const bytes = readFileSync(`${process.cwd()}/src/assets/afp-stamp.png`);
      return new Uint8Array(bytes);
    } catch {
      return null;
    }
  }

  if (typeof document !== "undefined") {
    try {
      const response = await fetch(afpStampUrl);
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    }
  }

  return null;
}

export async function loadLogoPngBytes(): Promise<Uint8Array | null> {
  if (typeof process !== "undefined" && process.versions?.node) {
    try {
      const { readFileSync } = await import("node:fs");
      const bytes = readFileSync(`${process.cwd()}/src/assets/ffi-logo.png`);
      return new Uint8Array(bytes);
    } catch {
      return null;
    }
  }

  if (typeof document !== "undefined") {
    try {
      const response = await fetch(ffiLogoUrl);
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    }
  }

  return null;
}

function safeText(value: unknown, fallback = "-"): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function snapshotRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function buildRecommendationPdfPayload(
  document: VerifiedRecommendationDocument,
  verificationToken: string,
  verificationUrl: string,
): RecommendationPdfPayload {
  const snapshot = snapshotRecord(document.snapshot);
  const startDate = safeText(snapshot.start_date, "Tanggal belum ditentukan");
  const endDate = safeText(snapshot.end_date, startDate);

  return {
    documentNumber: document.document_number,
    verificationToken,
    verificationUrl,
    issuedAt: document.issued_at,
    contentHash: document.content_hash,
    eventName: safeText(snapshot.name, "Event Futsal"),
    eventDates: startDate === endDate ? startDate : `${startDate} s.d. ${endDate}`,
    eventLocation: safeText(snapshot.location, "Lokasi belum ditentukan"),
    kabupatenKotaName: safeText(snapshot.kabupaten_kota, "Wilayah belum ditentukan"),
    category: safeText(snapshot.category, "Turnamen futsal"),
    applicantName: safeText(snapshot.applicant_name, "Pemohon"),
    applicantOrganization: safeText(snapshot.applicant_organization, "Organisasi penyelenggara"),
    applicantPhone: typeof snapshot.applicant_phone === "string" ? snapshot.applicant_phone : null,
    approverName: safeText(snapshot.approved_by, "Admin AFP Sulsel"),
  };
}

export function buildRecommendationPdfTextLines(payload: RecommendationPdfPayload): string[] {
  return [
    `Nomor Surat: ${payload.documentNumber}`,
    `Nomor Registrasi: ${payload.documentNumber}`,
    "Lampiran: -",
    "Perihal: Rekomendasi Penyelenggaraan Turnamen",
    `Token Verifikasi: ${payload.verificationToken}`,
    `Memberikan Rekomendasi Resmi kepada ${payload.applicantOrganization} (PIC: ${payload.applicantName}) untuk penyelenggaraan kegiatan berikut:`,
    `Nama Kegiatan: ${payload.eventName}`,
    `Waktu Pelaksanaan: ${payload.eventDates}`,
    `Tempat/Venue: ${payload.eventLocation}`,
    `Wilayah Kabupaten/Kota: ${payload.kabupatenKotaName}`,
    `Kategori: ${payload.category}`,
    "Penyelenggara wajib berkoordinasi dengan AFK setempat, memperoleh izin kepolisian sesuai ketentuan, serta menggunakan perangkat wasit resmi berlisensi AFP/AFK Sulsel.",
    `Pemohon/Penanggung Jawab: ${payload.applicantName}`,
    `Organisasi: ${payload.applicantOrganization}`,
    ...(payload.applicantPhone ? [`Kontak WhatsApp: ${payload.applicantPhone}`] : []),
    `Tanggal Pengesahan: ${payload.issuedAt}`,
    `Pejabat Pengesah: ${payload.approverName}`,
    `Token Verifikasi: ${payload.verificationToken}`,
    `Tautan Verifikasi: ${payload.verificationUrl}`,
    `Hash Integritas SHA-256: ${payload.contentHash}`,
  ];
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      line = candidate;
      continue;
    }

    if (line) lines.push(line);
    if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
      line = word;
      continue;
    }

    let fragment = "";
    for (const character of word) {
      const next = fragment + character;
      if (font.widthOfTextAtSize(next, fontSize) > maxWidth && fragment) {
        lines.push(fragment);
        fragment = character;
      } else {
        fragment = next;
      }
    }
    line = fragment;
  }

  if (line) lines.push(line);
  return lines;
}

function drawWrappedText(
  page: PDFPage,
  text: string,
  font: PDFFont,
  fontSize: number,
  x: number,
  y: number,
  width: number,
  lineHeight = fontSize + 4,
): number {
  const lines = wrapText(text, font, fontSize, width);
  lines.forEach((line, index) => {
    page.drawText(line, {
      x,
      y: y - index * lineHeight,
      size: fontSize,
      font,
      color: DARK_GRAY,
    });
  });
  return y - lines.length * lineHeight;
}

function formatIssuedDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("id-ID", { dateStyle: "long" }).format(date);
}

export function normalizeSvgMarkup(svg: string): string {
  const trimmed = svg.trim();
  if (/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(trimmed)) {
    return trimmed;
  }
  return trimmed.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("QR Code image could not be rendered."));
    image.src = src;
  });
}

async function svgToPngBytes(svg: string): Promise<Uint8Array> {
  if (typeof document === "undefined") throw new Error("QR Code rendering requires a browser.");

  const normalizedSvg = normalizeSvgMarkup(svg);
  const svgBlob = new Blob([normalizedSvg], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    let image: HTMLImageElement;
    try {
      image = await loadImage(svgUrl);
    } catch {
      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalizedSvg)}`;
      image = await loadImage(dataUrl);
    }

    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas rendering is unavailable.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("QR Code image could not be encoded."));
      }, "image/png");
    });
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function generateEventRecommendationPdf(payload: RecommendationPdfPayload): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage(PageSizes.A4);
  const { width, height } = page.getSize();
  const bodyWidth = width - PAGE_MARGIN * 2;

  const logoBytes = await loadLogoPngBytes();
  if (logoBytes) {
    const logo = await pdf.embedPng(logoBytes);
    const logoSize = logo.scaleToFit(110, 35);
    page.drawImage(logo, {
      x: (width - logoSize.width) / 2,
      y: height - 78,
      width: logoSize.width,
      height: logoSize.height,
    });
  }

  page.drawLine({ start: { x: PAGE_MARGIN, y: height - 108 }, end: { x: width - PAGE_MARGIN, y: height - 108 }, thickness: 2, color: ASSOCIATION_BLUE });
  page.drawLine({ start: { x: PAGE_MARGIN, y: height - 112 }, end: { x: width - PAGE_MARGIN, y: height - 112 }, thickness: 0.75, color: ASSOCIATION_BLUE });

  const issueDate = formatIssuedDate(payload.issuedAt);
  const city = safeText(payload.kabupatenKotaName, "Makassar");
  let cursorY = height - 137;

  page.drawText("No      : " + payload.documentNumber, { x: PAGE_MARGIN, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  page.drawText("Lamp    : -", { x: PAGE_MARGIN, y: cursorY - 14, size: 9, font: regular, color: DARK_GRAY });
  page.drawText("Perihal : Rekomendasi Penyelenggaraan Turnamen", { x: PAGE_MARGIN, y: cursorY - 28, size: 9, font: bold, color: DARK_GRAY });

  const rightText = `${city}, ${issueDate}`;
  const rightWidth = regular.widthOfTextAtSize(rightText, 9);
  page.drawText(rightText, { x: width - PAGE_MARGIN - rightWidth, y: cursorY, size: 9, font: regular, color: DARK_GRAY });

  cursorY -= 58;
  page.drawText("Kepada Yth,", { x: PAGE_MARGIN, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  page.drawText(`Ketua Pelaksana ${payload.eventName}`, { x: PAGE_MARGIN, y: cursorY - 14, size: 9, font: bold, color: DARK_GRAY });
  page.drawText("di Tempat", { x: PAGE_MARGIN, y: cursorY - 28, size: 9, font: regular, color: DARK_GRAY });

  cursorY -= 55;
  page.drawText("Salam Olahraga,", { x: PAGE_MARGIN, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  cursorY -= 18;

  const opening = `Sehubungan dengan adanya surat dari ${payload.applicantOrganization} (PIC: ${payload.applicantName}) perihal permohonan bantuan kerjasama perangkat pertandingan untuk pelaksanaan ${payload.eventName}, maka kami merekomendasikan wasit futsal Asosiasi Futsal Provinsi (AFP) Sulawesi Selatan untuk menyukseskan turnamen tersebut yang akan dilaksanakan pada:`;
  const openingLines = wrapText(opening, regular, 9, bodyWidth);
  openingLines.forEach((line, index) => {
    page.drawText(line, { x: PAGE_MARGIN, y: cursorY - index * 13, size: 9, font: regular, color: DARK_GRAY });
  });
  cursorY -= openingLines.length * 13 + 12;

  const tableX = PAGE_MARGIN;
  const labelWidth = 95;
  page.drawText("Hari/Tanggal", { x: tableX, y: cursorY, size: 9, font: bold, color: DARK_GRAY });
  page.drawText(":", { x: tableX + labelWidth - 10, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  page.drawText(payload.eventDates, { x: tableX + labelWidth, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  cursorY -= 18;
  page.drawText("Tempat", { x: tableX, y: cursorY, size: 9, font: bold, color: DARK_GRAY });
  page.drawText(":", { x: tableX + labelWidth - 10, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  page.drawText(`${payload.eventLocation}, ${payload.kabupatenKotaName}`, { x: tableX + labelWidth, y: cursorY, size: 9, font: regular, color: DARK_GRAY });

  cursorY -= 28;
  const closing = "Demikian surat rekomendasi ini kami sampaikan untuk digunakan sebagaimana mestinya. Atas perhatian dan atensinya, kami ucapkan terimakasih. Salam olahraga.";
  const closingLines = wrapText(closing, regular, 9, bodyWidth);
  closingLines.forEach((line, index) => {
    page.drawText(line, { x: PAGE_MARGIN, y: cursorY - index * 13, size: 9, font: regular, color: DARK_GRAY });
  });

  let signaturesY = Math.max(150, cursorY - closingLines.length * 13 - 42);
  page.drawText("Hormat Kami,", { x: width - PAGE_MARGIN - 180, y: signaturesY + 55, size: 9, font: regular, color: DARK_GRAY });

  const leftCenter = PAGE_MARGIN + 82;
  const rightCenter = width - PAGE_MARGIN - 82;
  page.drawText("Ketua Umum", { x: leftCenter - 35, y: signaturesY + 20, size: 9, font: bold, color: DARK_GRAY });
  page.drawText("Sekretaris Umum", { x: rightCenter - 50, y: signaturesY + 20, size: 9, font: bold, color: DARK_GRAY });

  page.drawLine({ start: { x: leftCenter - 65, y: signaturesY - 34 }, end: { x: leftCenter + 65, y: signaturesY - 34 }, thickness: 0.6, color: ASSOCIATION_BLUE });
  page.drawLine({ start: { x: rightCenter - 65, y: signaturesY - 34 }, end: { x: rightCenter + 65, y: signaturesY - 34 }, thickness: 0.6, color: ASSOCIATION_BLUE });
  page.drawText("AHMAD SUSANTO, S.TP.", { x: leftCenter - 58, y: signaturesY - 48, size: 8, font: bold, color: DARK_GRAY });
  const approverName = safeText(payload.approverName, "M. RIDWAN, S.Pd.");
  const approverWidth = bold.widthOfTextAtSize(approverName, 8);
  page.drawText(approverName, { x: rightCenter - approverWidth / 2, y: signaturesY - 48, size: 8, font: bold, color: DARK_GRAY });

  const stampCenterX = width / 2;
  const stampCenterY = signaturesY - 8;
  const stampBytes = await loadStampPngBytes();
  if (stampBytes) {
    const stamp = await pdf.embedPng(stampBytes);
    const stampSize = stamp.scaleToFit(85, 85);
    page.drawImage(stamp, {
      x: stampCenterX - stampSize.width / 2,
      y: stampCenterY - stampSize.height / 2,
      width: stampSize.width,
      height: stampSize.height,
      rotate: degrees(-6),
    });
  }

  if (typeof document !== "undefined" && !(typeof process !== "undefined" && process.versions?.node)) {
    try {
      const qrSvg = renderToStaticMarkup(createElement(QRCodeSVG, { value: payload.verificationUrl, size: 256, level: "H", includeMargin: true }));
      const qrImage = await pdf.embedPng(await svgToPngBytes(qrSvg));
      page.drawImage(qrImage, { x: stampCenterX - 35, y: Math.max(58, stampCenterY - 125), width: 70, height: 70 });
      const qrText = "Pindai untuk memeriksa keaslian dokumen elektronik";
      const qrTextWidth = regular.widthOfTextAtSize(qrText, 6);
      page.drawText(qrText, { x: stampCenterX - qrTextWidth / 2, y: Math.max(48, stampCenterY - 138), size: 6, font: regular, color: DARK_GRAY });
    } catch {
      // Node and browsers without Canvas still receive the complete document.
    }
  }

  page.drawLine({ start: { x: PAGE_MARGIN, y: 38 }, end: { x: width - PAGE_MARGIN, y: 38 }, thickness: 0.75, color: ASSOCIATION_BLUE });
  const footer = "Sekretariat: Jl. AP Pettarani No. 102 Makassar | Telp: 0811-4444-2222 | Instagram: @afpsulsel | Email: sulsel.afp@gmail.com";
  const footerWidth = regular.widthOfTextAtSize(footer, 6.5);
  page.drawText(footer, { x: (width - footerWidth) / 2, y: 24, size: 6.5, font: regular, color: ASSOCIATION_BLUE });

  return pdf.save();
}

export async function downloadEventRecommendationPdf(
  payload: RecommendationPdfPayload,
  filename: string,
): Promise<void> {
  if (typeof document === "undefined") throw new Error("PDF download is only available in a browser.");

  const bytes = await generateEventRecommendationPdf(payload);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: "application/pdf",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
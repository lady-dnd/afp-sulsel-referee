import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import ffiLogoUrl from "@/assets/ffi-logo.png";
import afpStampUrl from "@/assets/afp-stamp.png";
import { renderCode128BarcodePngBytes } from "@/lib/pdf/documentCodes";

export interface RefereeAssignmentOfficial {
  name: string;
  role: string;
  asal: string;
  status: "confirmed" | "pending";
}

export interface RefereeAssignmentLetterPayload {
  documentNumber: string;
  verificationToken: string;
  verificationUrl: string;
  issuedAt: string;
  contentHash: string;
  eventName: string;
  eventDates: string;
  eventLocation: string;
  kabupatenKotaName: string;
  officials: RefereeAssignmentOfficial[];
}

export interface VerifiedRefereeAssignmentDocument {
  document_number: string;
  issued_at: string;
  content_hash: string;
  snapshot?: unknown;
}

const PAGE_MARGIN = 50;
const DARK_GRAY = rgb(0.2, 0.2, 0.2);
const ASSOCIATION_BLUE = rgb(0.08, 0.28, 0.58);

function formatIssuedDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

function safeText(value: unknown, fallback = "-"): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function snapshotRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function formatEventDate(value: unknown): string {
  const text = safeText(value, "Tanggal belum ditentukan");
  const date = new Date(`${text.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? text
    : new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date);
}

export function mapOfficialRole(role: unknown): string {
  const text = safeText(role, "WASIT").toUpperCase();
  if (["PENGAWAS", "MATCH_COMMISSIONER", "PEMANTAU"].includes(text)) return "Pemantau";
  if (["UTAMA", "KEDUA", "KETIGA", "CADANGAN", "WASIT", "ASISTEN"].includes(text)) return "Wasit";
  return text.charAt(0) + text.slice(1).toLowerCase()
    .replace(/_/g, " ");
}

export function filterEligibleOfficialsForAssignmentLetter(assignments: unknown[]): RefereeAssignmentOfficial[] {
  return assignments
    .flatMap((assignment) => {
      if (!assignment || typeof assignment !== "object") return [];
      const item = assignment as Record<string, unknown>;
      if (item.deleted_at != null || (item.status !== "confirmed" && item.status !== "pending")) return [];
      const referee = item.referee && typeof item.referee === "object"
        ? item.referee as Record<string, unknown>
        : item;
      const kabupaten = referee.kabupaten_kota && typeof referee.kabupaten_kota === "object"
        ? referee.kabupaten_kota as Record<string, unknown>
        : null;
      const name = safeText(referee.full_name ?? item.full_name ?? item.name, "Nama belum tersedia");
      return [{
        name,
        role: mapOfficialRole(item.role),
        asal: safeText(kabupaten?.name ?? item.kabupaten_kota_name ?? item.kabupaten_kota, "-"),
        status: item.status as "confirmed" | "pending",
      }];
    })
    .sort((a, b) => a.role.localeCompare(b.role, "id-ID") || a.name.localeCompare(b.name, "id-ID"));
}

export function buildRefereeAssignmentLetterPayload(
  document: VerifiedRefereeAssignmentDocument,
  verificationToken: string,
  verificationUrl: string,
): RefereeAssignmentLetterPayload {
  const snapshot = snapshotRecord(document.snapshot);
  const startDate = snapshot.start_date;
  const endDate = snapshot.end_date;
  const formattedStart = formatEventDate(startDate);
  const formattedEnd = formatEventDate(endDate);
  const rawOfficials = Array.isArray(snapshot.assigned_officials)
    ? snapshot.assigned_officials
    : Array.isArray(snapshot.officials)
      ? snapshot.officials
      : [];
  const officials = rawOfficials
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .filter((item) => item.status !== "cancelled" && item.status !== "declined")
    .map((item) => ({
      name: safeText(item.fullName ?? item.full_name ?? item.name, "Nama belum tersedia"),
      role: mapOfficialRole(item.role),
      asal: safeText(item.kabupatenKotaName ?? item.kabupaten_kota_name ?? item.kabupaten_kota ?? item.asal),
      status: item.status === "confirmed" ? "confirmed" as const : "pending" as const,
    }));

  return {
    documentNumber: document.document_number,
    verificationToken,
    verificationUrl,
    issuedAt: document.issued_at,
    contentHash: document.content_hash,
    eventName: safeText(snapshot.name, "Event Futsal"),
    eventDates: formattedStart === formattedEnd ? formattedStart : `${formattedStart} s.d. ${formattedEnd}`,
    eventLocation: safeText(snapshot.location, "Lokasi belum ditentukan"),
    kabupatenKotaName: safeText(snapshot.kabupaten_kota),
    officials,
  };
}

export function buildRefereeAssignmentLetterTextLines(payload: RefereeAssignmentLetterPayload): string[] {
  return [
    `Makassar, ${formatIssuedDate(payload.issuedAt)}`,
    `Nomor: ${payload.documentNumber}`,
    payload.officials.length > 0
      ? "Lampiran: 1 (satu) lembar daftar perangkat pertandingan"
      : "Lampiran: -",
    "Perihal: Penugasan Perangkat Pertandingan",
    "Yth. Perangkat Pertandingan Terlampir",
    "Di",
    "Tempat",
    `Sehubungan dengan akan diselenggarakannya kegiatan "${payload.eventName}" yang akan dilaksanakan pada:`,
    `Hari/Tanggal: ${payload.eventDates}`,
    `Tempat: ${payload.eventLocation}${payload.kabupatenKotaName !== "-" ? `, ${payload.kabupatenKotaName}` : ""}`,
    "Maka dengan itu kami mengutus nama-nama terlampir untuk bertugas pada kegiatan tersebut dengan ketentuan:",
    "1. selambatnya 1 (satu) hari sebelum pertandingan sudah berada ditempat pertandingan dan wajib mengikuti pertemuan teknik;",
    "2. Melaksanakan pertandingan dengan benar demi kelancaran dan kesuksesan kegiatan yang dimaksud.",
    "3. Tidak menjalankan pertandingan apabila pihak yang dalam masa hukuman oleh AFP Sulsel memimpin atau mendampingi tim dan berada di dalam lapangan",
    "4. memperhatikan dan melaksanakan ketentuan-ketentuan yang berkaitan dengan rekomendasi kegiatan;",
    "5. membuat laporan kegiatan dan dikirimkan ke email: Sulsel.afp@gmail.com setelah kegiatan selesai.",
    "Demikian surat ini kami buat, atas perhatiannya kami ucapkan terima kasih. Wassalamu alaikum warahmatullahi wabarakatu.",
    `Barcode Nomor Surat: ${payload.documentNumber}`,
    `Barcode Verifikasi: ${payload.verificationUrl}`,
    `Hash Integritas SHA-256: ${payload.contentHash}`,
  ];
}

async function loadPng(url: string, nodePath: string): Promise<Uint8Array | null> {
  if (typeof process !== "undefined" && process.versions?.node) {
    try {
      const { readFileSync } = await import("node:fs");
      return new Uint8Array(readFileSync(`${process.cwd()}${nodePath}`));
    } catch {
      return null;
    }
  }
  if (typeof document !== "undefined") {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    }
  }
  return null;
}

async function svgToPngBytes(svgMarkup: string): Promise<Uint8Array> {
  const svgUrl = URL.createObjectURL(new Blob([svgMarkup], { type: "image/svg+xml" }));
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("QR image failed to load."));
      element.src = svgUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable.");
    context.drawImage(image, 0, 0, 256, 256);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error("QR encode failed.")), "image/png");
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
    else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrappedText(page: PDFPage, text: string, font: PDFFont, size: number, x: number, y: number, maxWidth: number, lineHeight: number): number {
  let cursor = y;
  for (const line of wrapText(text, font, size, maxWidth)) {
    page.drawText(line, { x, y: cursor, size, font, color: DARK_GRAY });
    cursor -= lineHeight;
  }
  return cursor;
}

function drawFooter(page: PDFPage, regular: PDFFont, width: number) {
  page.drawLine({ start: { x: PAGE_MARGIN, y: 38 }, end: { x: width - PAGE_MARGIN, y: 38 }, thickness: 0.75, color: ASSOCIATION_BLUE });
  const footer = "Asosiasi Futsal Provinsi Sulawesi Selatan | Jl. Daeng Tata Raya No. 15 Makassar 90224 | Sulsel.afp@gmail.com | +62 812 22541996";
  const footerWidth = regular.widthOfTextAtSize(footer, 6.5);
  page.drawText(footer, { x: (width - footerWidth) / 2, y: 24, size: 6.5, font: regular, color: ASSOCIATION_BLUE });
}

export async function generateRefereeAssignmentLetterPdf(payload: RefereeAssignmentLetterPayload): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logoBytes = await loadPng(ffiLogoUrl, "/src/assets/ffi-logo.png");
  const stampBytes = await loadPng(afpStampUrl, "/src/assets/afp-stamp.png");

  const page = pdf.addPage(PageSizes.A4);
  const { width, height } = page.getSize();
  const bodyWidth = width - PAGE_MARGIN * 2;

  if (logoBytes) {
    const logo = await pdf.embedPng(logoBytes);
    const size = logo.scaleToFit(110, 35);
    page.drawImage(logo, { x: (width - size.width) / 2, y: height - 78, width: size.width, height: size.height });
  }
  page.drawLine({ start: { x: PAGE_MARGIN, y: height - 108 }, end: { x: width - PAGE_MARGIN, y: height - 108 }, thickness: 2, color: ASSOCIATION_BLUE });

  let cursorY = height - 137;
  page.drawText(`Nomor : ${payload.documentNumber}`, { x: PAGE_MARGIN, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  const issuedText = `Makassar, ${formatIssuedDate(payload.issuedAt)}`;
  page.drawText(issuedText, { x: width - PAGE_MARGIN - regular.widthOfTextAtSize(issuedText, 9), y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  cursorY -= 14;
  page.drawText(payload.officials.length > 0 ? "Lampiran : 1 (satu) lembar daftar perangkat pertandingan" : "Lampiran : -", { x: PAGE_MARGIN, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  cursorY -= 14;
  page.drawText("Perihal : Penugasan Perangkat Pertandingan", { x: PAGE_MARGIN, y: cursorY, size: 9, font: bold, color: DARK_GRAY });
  cursorY -= 30;
  cursorY = drawWrappedText(page, "Yth. Perangkat Pertandingan Terlampir", regular, 9, PAGE_MARGIN, cursorY, bodyWidth, 12);
  cursorY = drawWrappedText(page, "Di", regular, 9, PAGE_MARGIN, cursorY - 4, bodyWidth, 12);
  cursorY = drawWrappedText(page, "Tempat", regular, 9, PAGE_MARGIN, cursorY - 4, bodyWidth, 12);
  cursorY -= 12;
  cursorY = drawWrappedText(page, `Sehubungan dengan akan diselenggarakannya kegiatan "${payload.eventName}" yang akan dilaksanakan pada:`, regular, 9, PAGE_MARGIN, cursorY, bodyWidth, 12) - 4;

  const drawDetail = (label: string, value: string) => {
    page.drawText(`${label} :`, { x: PAGE_MARGIN, y: cursorY, size: 9, font: bold, color: DARK_GRAY });
    const lines = wrapText(value, regular, 9, bodyWidth - 96);
    lines.forEach((line, index) => page.drawText(line, { x: PAGE_MARGIN + 96, y: cursorY - index * 12, size: 9, font: regular, color: DARK_GRAY }));
    cursorY -= Math.max(14, lines.length * 12);
  };
  drawDetail("Hari/Tanggal", payload.eventDates);
  drawDetail("Tempat", `${payload.eventLocation}${payload.kabupatenKotaName !== "-" ? `, ${payload.kabupatenKotaName}` : ""}`);
  cursorY -= 5;
  cursorY = drawWrappedText(page, "Maka dengan itu kami mengutus nama-nama terlampir untuk bertugas pada kegiatan tersebut dengan ketentuan,", regular, 9, PAGE_MARGIN, cursorY, bodyWidth, 12) - 4;

  const conditions = [
    "selambatnya 1 (satu) hari sebelum pertandingan sudah berada ditempat pertandingan dan wajib mengikuti pertemuan teknik;",
    "Melaksanakan pertandingan dengan benar demi kelancaran dan kesuksesan kegiatan yang dimaksud.",
    "Tidak menjalankan pertandingan apabila pihak yang dalam masa hukuman oleh AFP Sulsel memimpin atau mendampingi tim dan berada di dalam lapangan",
    "memperhatikan dan melaksanakan ketentuan-ketentuan yang berkaitan dengan rekomendasi kegiatan;",
    "membuat laporan kegiatan dan dikirimkan ke email: Sulsel.afp@gmail.com setelah kegiatan selesai.",
  ];
  conditions.forEach((condition, index) => {
    cursorY = drawWrappedText(page, `${index + 1}. ${condition}`, regular, 8.5, PAGE_MARGIN, cursorY, bodyWidth, 11) - 2;
  });
  cursorY = drawWrappedText(page, "Demikian surat ini kami buat, atas perhatiannya kami ucapkan terima kasih. Wassalamu alaikum warahmatullahi wabarakatu.", regular, 9, PAGE_MARGIN, cursorY - 6, bodyWidth, 12) - 4;

  const signatureX = width - PAGE_MARGIN - 190;
  const signaturesY = Math.max(205, cursorY - 8);
  const signatureQrSize = 52;
  page.drawText("Asosiasi Futsal Provinsi Sulawesi Selatan", { x: signatureX, y: signaturesY, size: 8.5, font: regular, color: DARK_GRAY });
  const secretaryWidth = regular.widthOfTextAtSize("Sekretaris", 8);
  page.drawText("Sekretaris", { x: signatureX + (190 - secretaryWidth) / 2, y: signaturesY - 14, size: 8, font: regular, color: DARK_GRAY });

  if (stampBytes) {
    const stamp = await pdf.embedPng(stampBytes);
    const size = stamp.scaleToFit(76, 76);
    page.drawImage(stamp, {
      x: signatureX - 66 - size.width / 2,
      y: signaturesY - 48 - size.height / 2,
      width: size.width,
      height: size.height,
    });
  }

  const signatureQrX = signatureX + 190 - signatureQrSize;
  const signatureQrY = signaturesY - 18 - signatureQrSize;
  if (typeof document !== "undefined" && !(typeof process !== "undefined" && process.versions?.node)) {
    try {
      const qrSvg = renderToStaticMarkup(createElement(QRCodeSVG, { value: payload.verificationUrl, size: 256, level: "H", includeMargin: true }));
      const qrImage = await pdf.embedPng(await svgToPngBytes(qrSvg));
      page.drawImage(qrImage, { x: signatureQrX, y: signatureQrY, width: signatureQrSize, height: signatureQrSize });
    } catch {
      // QR remains optional.
    }
  }
  const electronicText = "Ditandatangani secara elektronik";
  const electronicWidth = regular.widthOfTextAtSize(electronicText, 6);
  page.drawText(electronicText, { x: signatureX + (190 - electronicWidth) / 2, y: signatureQrY - 10, size: 6, font: regular, color: DARK_GRAY });
  const signatoryWidth = bold.widthOfTextAtSize("Nursalam", 8.5);
  page.drawText("Nursalam", { x: signatureX + (190 - signatoryWidth) / 2, y: signatureQrY - 24, size: 8.5, font: bold, color: DARK_GRAY });

  let copyY = signaturesY - 82;
  page.drawText("Tembusan:", { x: PAGE_MARGIN, y: copyY, size: 7.5, font: bold, color: DARK_GRAY });
  ["1. Ketua AFP SulSel Sebagai Laporan", "2. Ketua AFK Setempat", "3. Arsip"].forEach((line, index) => {
    page.drawText(line, { x: PAGE_MARGIN, y: copyY - (index + 1) * 10, size: 7.5, font: regular, color: DARK_GRAY });
  });

  if (typeof document !== "undefined" && !(typeof process !== "undefined" && process.versions?.node)) {
    try {
      const barcodeBytes = await renderCode128BarcodePngBytes(payload.documentNumber);
      if (barcodeBytes) {
        const barcode = await pdf.embedPng(barcodeBytes);
        const barcodeSize = barcode.scaleToFit(185, 30);
        page.drawImage(barcode, { x: PAGE_MARGIN, y: 52, width: barcodeSize.width, height: barcodeSize.height });
        const documentNumberWidth = regular.widthOfTextAtSize(payload.documentNumber, 6.5);
        page.drawText(payload.documentNumber, {
          x: PAGE_MARGIN + (185 - documentNumberWidth) / 2,
          y: 44,
          size: 6.5,
          font: regular,
          color: DARK_GRAY,
        });
      }
    } catch {
      // Barcode remains optional.
    }
  }
  drawFooter(page, regular, width);

  const appendix = pdf.addPage(PageSizes.A4);
  const appendixSize = appendix.getSize();
  if (logoBytes) {
    const logo = await pdf.embedPng(logoBytes);
    const size = logo.scaleToFit(110, 35);
    appendix.drawImage(logo, { x: (appendixSize.width - size.width) / 2, y: appendixSize.height - 78, width: size.width, height: size.height });
  }
  appendix.drawText(`Lampiran Surat Nomor: ${payload.documentNumber}`, { x: appendixSize.width - PAGE_MARGIN - 220, y: appendixSize.height - 145, size: 9, font: regular, color: DARK_GRAY });
  appendix.drawText("DAFTAR NAMA PERANGKAT PERTANDINGAN", { x: (appendixSize.width - bold.widthOfTextAtSize("DAFTAR NAMA PERANGKAT PERTANDINGAN", 12)) / 2, y: appendixSize.height - 175, size: 12, font: bold, color: DARK_GRAY });

  const tableTop = appendixSize.height - 205;
  const columns = [40, 230, 120, 82];
  const headers = ["NO", "NAMA", "JABATAN", "ASAL"];
  let tableX = PAGE_MARGIN;
  headers.forEach((header, index) => {
    appendix.drawRectangle({ x: tableX, y: tableTop - 24, width: columns[index], height: 24, borderWidth: 0.6, borderColor: DARK_GRAY });
    appendix.drawText(header, { x: tableX + (columns[index] - bold.widthOfTextAtSize(header, 8)) / 2, y: tableTop - 16, size: 8, font: bold, color: DARK_GRAY });
    tableX += columns[index];
  });

  let rowY = tableTop - 24;
  const rowHeight = 30;
  payload.officials.forEach((official, index) => {
    if (rowY - rowHeight < 80) {
      drawFooter(appendix, regular, appendixSize.width);
      const nextPage = pdf.addPage(PageSizes.A4);
      rowY = nextPage.getSize().height - 80;
      const nextWidth = nextPage.getSize().width;
      nextPage.drawText(`Lampiran Surat Nomor: ${payload.documentNumber}`, { x: nextWidth - PAGE_MARGIN - 220, y: nextPage.getSize().height - 50, size: 9, font: regular, color: DARK_GRAY });
      return;
    }
    rowY -= rowHeight;
    const values = [String(index + 1), official.name, official.role, official.asal];
    let cellX = PAGE_MARGIN;
    values.forEach((value, columnIndex) => {
      appendix.drawRectangle({ x: cellX, y: rowY, width: columns[columnIndex], height: rowHeight, borderWidth: 0.5, borderColor: DARK_GRAY });
      const lines = wrapText(value, regular, 7.5, columns[columnIndex] - 8);
      lines.slice(0, 3).forEach((line, lineIndex) => appendix.drawText(line, { x: cellX + 4, y: rowY + rowHeight - 10 - lineIndex * 9, size: 7.5, font: regular, color: DARK_GRAY }));
      cellX += columns[columnIndex];
    });
  });

  if (typeof document !== "undefined" && !(typeof process !== "undefined" && process.versions?.node)) {
    try {
      const appendixBarcodeBytes = await renderCode128BarcodePngBytes(payload.documentNumber);
      if (appendixBarcodeBytes) {
        const appendixBarcode = await pdf.embedPng(appendixBarcodeBytes);
        const appendixBarcodeSize = appendixBarcode.scaleToFit(185, 30);
        appendix.drawImage(appendixBarcode, {
          x: PAGE_MARGIN,
          y: 52,
          width: appendixBarcodeSize.width,
          height: appendixBarcodeSize.height,
        });
        const appendixDocumentNumberWidth = regular.widthOfTextAtSize(payload.documentNumber, 6.5);
        appendix.drawText(payload.documentNumber, {
          x: PAGE_MARGIN + (185 - appendixDocumentNumberWidth) / 2,
          y: 44,
          size: 6.5,
          font: regular,
          color: DARK_GRAY,
        });
      }
    } catch {
      // Barcode remains optional.
    }
  }
  drawFooter(appendix, regular, appendixSize.width);

  return pdf.save();
}

export async function downloadRefereeAssignmentLetterPdf(payload: RefereeAssignmentLetterPayload, filename: string): Promise<void> {
  if (typeof document === "undefined") throw new Error("PDF download is only available in a browser.");
  const bytes = await generateRefereeAssignmentLetterPdf(payload);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

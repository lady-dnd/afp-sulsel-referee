import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { PDFDocument, PageSizes, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import ffiLogoUrl from "@/assets/ffi-logo.png";
import afpStampUrl from "@/assets/afp-stamp.png";
import type { RecommendationRefereeAttachment } from "@/lib/eventRecommendation";
import { renderCode128BarcodePngBytes } from "@/lib/pdf/documentCodes";

export interface RecommendationRefereeAppendixItem {
  name: string;
  role: string;
  assignmentStatus: string;
  licenseLevel: string;
  kabupatenKota: string;
}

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
  requestLetterNumber?: string | null;
  signatoryName: string;
  referees: RecommendationRefereeAppendixItem[];
  assignedReferees?: RecommendationRefereeAttachment[];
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
const RECOMMENDATION_SIGNATORY = "Nursalam";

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

function formatEventDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(date);
}

export function buildRecommendationPdfPayload(
  document: VerifiedRecommendationDocument,
  verificationToken: string,
  verificationUrl: string,
): RecommendationPdfPayload {
  const snapshot = snapshotRecord(document.snapshot);
  const startDate = safeText(snapshot.start_date, "Tanggal belum ditentukan");
  const endDate = safeText(snapshot.end_date, startDate);
  const formattedStartDate = formatEventDate(startDate);
  const formattedEndDate = formatEventDate(endDate);
  const rawReferees = Array.isArray(snapshot.assigned_referees)
    ? snapshot.assigned_referees
    : Array.isArray(snapshot.referees)
      ? snapshot.referees
      : [];
  const referees = rawReferees
    .map((referee) => {
      if (!referee || typeof referee !== "object") return null;
      const item = referee as Record<string, unknown>;
      const status = safeText(item.status ?? item.assignment_status, "pending");
      return {
        name: safeText(item.fullName ?? item.full_name ?? item.name, "Nama belum tersedia"),
        role: safeText(item.role, "CADANGAN"),
        assignmentStatus: status === "confirmed" ? "confirmed" : "pending",
        licenseLevel: safeText(item.licenseLevel ?? item.license_level, "-"),
        kabupatenKota: safeText(item.kabupatenKotaName ?? item.kabupaten_kota_name ?? item.kabupaten_kota, "-"),
      };
    })
    .filter((item): item is RecommendationRefereeAppendixItem => item !== null);

  return {
    documentNumber: document.document_number,
    verificationToken,
    verificationUrl,
    issuedAt: document.issued_at,
    contentHash: document.content_hash,
    eventName: safeText(snapshot.name, "Event Futsal"),
    eventDates: formattedStartDate === formattedEndDate
      ? formattedStartDate
      : `${formattedStartDate} s.d. ${formattedEndDate}`,
    eventLocation: safeText(snapshot.location, "Lokasi belum ditentukan"),
    kabupatenKotaName: safeText(snapshot.kabupaten_kota, "Wilayah belum ditentukan"),
    category: safeText(snapshot.category, "Turnamen futsal"),
    applicantName: safeText(snapshot.applicant_name, "Pemohon"),
    applicantOrganization: safeText(snapshot.applicant_organization, "Organisasi penyelenggara"),
    applicantPhone: typeof snapshot.applicant_phone === "string" ? snapshot.applicant_phone : null,
    requestLetterNumber: typeof snapshot.request_letter_number === "string" ? snapshot.request_letter_number : null,
    signatoryName: RECOMMENDATION_SIGNATORY,
    referees,
    assignedReferees: referees.map((referee) => ({
      fullName: referee.name,
      licenseLevel: referee.licenseLevel === "-" ? null : referee.licenseLevel,
      kabupatenKotaName: referee.kabupatenKota === "-" ? null : referee.kabupatenKota,
      role: referee.role,
      status: referee.assignmentStatus === "confirmed" ? "confirmed" : "pending",
    })),
  };
}

function buildRecommendationConditions(): string[] {
  return [
    "Menggunakan wasit yang ditugaskan oleh AFP Sulsel",
    "Wajib menyiapkan tenaga medis dan pihak keamanan dari Kepolisian",
    "Pertandingan dilaksanakan paling tidak melebihi Pukul 21.00 Wita",
    "Tidak melibatkan dalam pertandingan baik dalam bentuk Administratif, Kegiatan, Hukum dan hal-hal lainnya kepada pihak yang dalam masa hukuman oleh AFP Sulsel",
  ];
}

export function buildRecommendationPdfTextLines(payload: RecommendationPdfPayload): string[] {
  return [
    `Makassar, ${formatIssuedDate(payload.issuedAt)}`,
    `Nomor: ${payload.documentNumber}`,
    "Lampiran: -",
    "Perihal: Rekomendasi Kegiatan",
    `Yth. ${payload.applicantOrganization}`,
    `Cq. Ketua Panitia ${payload.eventName}`,
    "di",
    "Tempat",
    `Sehubungan dengan surat nomor: ${payload.requestLetterNumber || "-"} terkait permohonan rekomendasi kegiatan turnamen futsal dengan tema "${payload.eventName}" ${payload.category} yang diselenggarakan oleh ${payload.applicantOrganization}, maka dengan ini kami memberikan Rekomendasi terkait kegiatan tersebut yang akan dilaksanakan pada:`,
    `Hari/Tanggal: ${payload.eventDates}`,
    `Tempat: ${payload.eventLocation}, ${payload.kabupatenKotaName}`,
    `Kategori: ${payload.category}`,
    `Penyelenggara: ${payload.applicantOrganization} (${payload.applicantName})`,
    "Dengan ketentuan:",
    ...buildRecommendationConditions().map((condition, index) => `${index + 1}. ${condition}`),
    "Bilamana ketentuan di atas Tidak Dilaksanakan, maka dengan itu surat rekomendasi ini dianggap tidak berlaku.",
    "Demikian surat ini kami buat, atas perhatiannya kami ucapkan terima kasih. Wassalamu alaikum warahmatullahi wabarakatu.",
    "Asosiasi Futsal Provinsi Sulawesi Selatan",
    `Sekretaris AFP Sulawesi Selatan: ${payload.signatoryName}`,
    "Tembusan:",
    "1. Ketua AFP Sulawesi Selatan (sebagai laporan)",
    "2. Ketua AFK setempat",
    "3. Arsip",
    `Barcode Verifikasi: ${payload.verificationUrl}`,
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
  let cursorY = height - 137;
  const drawBodyParagraph = (text: string, font: PDFFont = regular, fontSize = 9, gap = 7) => {
    cursorY = drawWrappedText(page, text, font, fontSize, PAGE_MARGIN, cursorY, bodyWidth, fontSize + 3) - gap;
  };

  const numberText = `Nomor: ${payload.documentNumber}`;
  const rightText = `Makassar, ${issueDate}`;
  const rightWidth = regular.widthOfTextAtSize(rightText, 9);
  page.drawText(numberText, { x: PAGE_MARGIN, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  page.drawText(rightText, { x: width - PAGE_MARGIN - rightWidth, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  cursorY -= 14;
  page.drawText("Lampiran: -", { x: PAGE_MARGIN, y: cursorY, size: 9, font: regular, color: DARK_GRAY });
  cursorY -= 14;
  page.drawText("Perihal: Rekomendasi Kegiatan", { x: PAGE_MARGIN, y: cursorY, size: 9, font: bold, color: DARK_GRAY });

  cursorY -= 30;
  drawBodyParagraph(`Yth. ${payload.applicantOrganization}`, regular, 9, 2);
  drawBodyParagraph(`Cq. Ketua Panitia ${payload.eventName}`, bold, 9, 2);
  drawBodyParagraph("di", regular, 9, 2);
  drawBodyParagraph("Tempat", regular, 9, 12);

  drawBodyParagraph(
    `Sehubungan dengan surat nomor: ${payload.requestLetterNumber || "-"} terkait permohonan rekomendasi kegiatan turnamen futsal dengan tema "${payload.eventName}" ${payload.category} yang diselenggarakan oleh ${payload.applicantOrganization}, maka dengan ini kami memberikan Rekomendasi terkait kegiatan tersebut yang akan dilaksanakan pada:`,
  );

  const detailX = PAGE_MARGIN;
  const labelWidth = 96;
  const valueX = detailX + labelWidth;
  const drawDetail = (label: string, value: string) => {
    const labelText = `${label}:`;
    page.drawText(labelText, { x: detailX, y: cursorY, size: 9, font: bold, color: DARK_GRAY });
    const lines = wrapText(value, regular, 9, bodyWidth - labelWidth);
    lines.forEach((line, index) => {
      page.drawText(line, { x: valueX, y: cursorY - index * 12, size: 9, font: regular, color: DARK_GRAY });
    });
    cursorY -= Math.max(14, lines.length * 12);
  };

  drawDetail("Hari/Tanggal", payload.eventDates);
  drawDetail("Tempat", `${payload.eventLocation}, ${payload.kabupatenKotaName}`);
  cursorY -= 5;
  drawBodyParagraph("Dengan ketentuan:", bold, 9, 3);

  buildRecommendationConditions().forEach((condition, index) => {
    drawBodyParagraph(`${index + 1}. ${condition}`, regular, 8.5, 2);
  });

  drawBodyParagraph("Bilamana ketentuan di atas Tidak Dilaksanakan, maka dengan itu surat rekomendasi ini dianggap tidak berlaku.", regular, 9, 4);
  drawBodyParagraph("Demikian surat ini kami buat, atas perhatiannya kami ucapkan terima kasih. Wassalamu alaikum warahmatullahi wabarakatu.", regular, 9, 2);

  const signaturesY = Math.max(205, cursorY - 12);
  const signatureX = width - PAGE_MARGIN - 190;
  const signatureQrSize = 52;
  drawWrappedText(page, "Asosiasi Futsal Provinsi Sulawesi Selatan", regular, 8.5, signatureX, signaturesY, 190, 11);
  const secretaryWidth = regular.widthOfTextAtSize("Sekretaris", 8);
  page.drawText("Sekretaris", { x: signatureX + (190 - secretaryWidth) / 2, y: signaturesY - 14, size: 8, font: regular, color: DARK_GRAY });

  const signatureQrX = signatureX + (190 - signatureQrSize) / 2;
  const signatureQrY = signaturesY - 18 - signatureQrSize;
  if (typeof document !== "undefined" && !(typeof process !== "undefined" && process.versions?.node)) {
    try {
      const qrSvg = renderToStaticMarkup(createElement(QRCodeSVG, { value: payload.verificationUrl, size: 256, level: "H", includeMargin: true }));
      const qrImage = await pdf.embedPng(await svgToPngBytes(qrSvg));
      page.drawImage(qrImage, { x: signatureQrX, y: signatureQrY, width: signatureQrSize, height: signatureQrSize });
    } catch {
      // QR remains optional in environments without Canvas.
    }
  }
  const electronicText = "Ditandatangani secara elektronik";
  const electronicWidth = regular.widthOfTextAtSize(electronicText, 6);
  page.drawText(electronicText, { x: signatureX + (190 - electronicWidth) / 2, y: signatureQrY - 10, size: 6, font: regular, color: DARK_GRAY });
  const signatoryName = payload.signatoryName || "Nursalam";
  const signatoryWidth = bold.widthOfTextAtSize(signatoryName, 8.5);
  page.drawText(signatoryName, { x: signatureX + (190 - signatoryWidth) / 2, y: signatureQrY - 24, size: 8.5, font: bold, color: DARK_GRAY });

  let copyY = signaturesY - 82;
  page.drawText("Tembusan:", { x: PAGE_MARGIN, y: copyY, size: 7.5, font: bold, color: DARK_GRAY });
  ["1. Ketua AFP Sulawesi Selatan (sebagai laporan)", "2. Ketua AFK setempat", "3. Arsip"].forEach((line, index) => {
    page.drawText(line, { x: PAGE_MARGIN, y: copyY - (index + 1) * 10, size: 7.5, font: regular, color: DARK_GRAY });
  });

  const stampCenterX = signatureX - 66;
  const stampCenterY = signaturesY - 48;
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
      // Barcode remains optional in environments without Canvas.
    }
  }

  page.drawLine({ start: { x: PAGE_MARGIN, y: 38 }, end: { x: width - PAGE_MARGIN, y: 38 }, thickness: 0.75, color: ASSOCIATION_BLUE });
  const footer = "Asosiasi Futsal Provinsi Sulawesi Selatan | Jl. Daeng Tata Raya No. 15 Makassar 90224 | Sulsel.afp@gmail.com | +62 812 22541996";
  const footerWidth = regular.widthOfTextAtSize(footer, 6.5);
  page.drawText(footer, { x: (width - footerWidth) / 2, y: 24, size: 6.5, font: regular, color: ASSOCIATION_BLUE });

  if (false && payload.referees.length > 0) {
    const appendix = pdf.addPage(PageSizes.A4);
    const appendixSize = appendix.getSize();
    const appendixWidth = appendixSize.width - PAGE_MARGIN * 2;

    if (logoBytes) {
      const appendixLogo = await pdf.embedPng(logoBytes as Uint8Array);
      const appendixLogoSize = appendixLogo.scaleToFit(110, 35);
      appendix.drawImage(appendixLogo, {
        x: (appendixSize.width - appendixLogoSize.width) / 2,
        y: appendixSize.height - 78,
        width: appendixLogoSize.width,
        height: appendixLogoSize.height,
      });
    }

    appendix.drawLine({ start: { x: PAGE_MARGIN, y: appendixSize.height - 108 }, end: { x: appendixSize.width - PAGE_MARGIN, y: appendixSize.height - 108 }, thickness: 2, color: ASSOCIATION_BLUE });
    appendix.drawText("LAMPIRAN SURAT REKOMENDASI", { x: PAGE_MARGIN, y: appendixSize.height - 145, size: 12, font: bold, color: DARK_GRAY });
    appendix.drawText(`Nomor: ${payload.documentNumber}`, { x: PAGE_MARGIN, y: appendixSize.height - 165, size: 9, font: regular, color: DARK_GRAY });
    appendix.drawText(`Event: ${payload.eventName}`, { x: PAGE_MARGIN, y: appendixSize.height - 180, size: 9, font: bold, color: DARK_GRAY });
    appendix.drawText(`Tanggal: ${payload.eventDates}`, { x: PAGE_MARGIN, y: appendixSize.height - 195, size: 9, font: regular, color: DARK_GRAY });
    appendix.drawText(`Lokasi: ${payload.eventLocation}`, { x: PAGE_MARGIN, y: appendixSize.height - 210, size: 9, font: regular, color: DARK_GRAY });

    const tableTop = appendixSize.height - 240;
    const columns = [26, 170, 88, 72, 62, 54];
    const headers = ["No", "Nama Wasit", "AFK Kab/Kota", "Lisensi", "Peran", "Status"];
    let tableX = PAGE_MARGIN;
    headers.forEach((header, index) => {
      appendix.drawRectangle({ x: tableX, y: tableTop - 24, width: columns[index], height: 24, borderWidth: 0.6, color: rgb(1, 1, 1), borderColor: DARK_GRAY });
      appendix.drawText(header, { x: tableX + 4, y: tableTop - 16, size: 7.5, font: bold, color: DARK_GRAY });
      tableX += columns[index];
    });

    let rowY = tableTop - 24;
    payload.referees.forEach((referee, index) => {
      const rowHeight = 30;
      rowY -= rowHeight;
      const values = [
        String(index + 1),
        referee.name,
        referee.kabupatenKota,
        referee.licenseLevel,
        referee.role,
        referee.assignmentStatus === "confirmed" ? "Terkonfirmasi" : "Menunggu",
      ];
      let cellX = PAGE_MARGIN;
      values.forEach((value, columnIndex) => {
        appendix.drawRectangle({ x: cellX, y: rowY, width: columns[columnIndex], height: rowHeight, borderWidth: 0.5, borderColor: DARK_GRAY });
        const lines = wrapText(value, regular, 7, columns[columnIndex] - 8);
        lines.slice(0, 3).forEach((line, lineIndex) => {
          appendix.drawText(line, { x: cellX + 4, y: rowY + rowHeight - 10 - lineIndex * 9, size: 7, font: regular, color: DARK_GRAY });
        });
        cellX += columns[columnIndex];
      });
    });

    const signatureY = Math.max(120, rowY - 55);
    const signatureX = appendixSize.width - PAGE_MARGIN - 190;
    appendix.drawText("Asosiasi Futsal Provinsi Sulawesi Selatan", { x: signatureX, y: signatureY, size: 8.5, font: regular, color: DARK_GRAY });
    appendix.drawText("Sekretaris AFP Sulawesi Selatan", { x: signatureX, y: signatureY - 12, size: 8.5, font: regular, color: DARK_GRAY });
    appendix.drawText(payload.signatoryName, { x: signatureX + 55, y: signatureY - 62, size: 9, font: bold, color: DARK_GRAY });

    if (typeof document !== "undefined" && !(typeof process !== "undefined" && process.versions?.node)) {
      try {
        const qrSvg = renderToStaticMarkup(createElement(QRCodeSVG, { value: payload.verificationUrl, size: 256, level: "H", includeMargin: true }));
        const qrImage = await pdf.embedPng(await svgToPngBytes(qrSvg));
        appendix.drawImage(qrImage, { x: PAGE_MARGIN, y: 55, width: 64, height: 64 });
      } catch {
        // QR remains optional in environments without Canvas.
      }
    }

    appendix.drawLine({ start: { x: PAGE_MARGIN, y: 38 }, end: { x: appendixSize.width - PAGE_MARGIN, y: 38 }, thickness: 0.75, color: ASSOCIATION_BLUE });
    const appendixFooter = "Lampiran daftar wasit · AFP Sulawesi Selatan · Verifikasi QR: dokumen elektronik resmi";
    const appendixFooterWidth = regular.widthOfTextAtSize(appendixFooter, 7);
    appendix.drawText(appendixFooter, { x: (appendixSize.width - appendixFooterWidth) / 2, y: 24, size: 7, font: regular, color: ASSOCIATION_BLUE });
  }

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
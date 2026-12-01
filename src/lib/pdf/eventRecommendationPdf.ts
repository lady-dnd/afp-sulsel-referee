import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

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
    "Lampiran: 1 (Satu) Berkas",
    "Perihal: REKOMENDASI PENYELENGGARAAN TURNAMEN FUTSAL",
    "Dasar: Statuta PSSI dan AD/ART Federasi Futsal Indonesia (FFI).",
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
  let page = pdf.addPage(PageSizes.A4);
  const { width, height } = page.getSize();
  const centerText = (text: string, y: number, font: PDFFont, size: number) => {
    const textWidth = font.widthOfTextAtSize(text, size);
    page.drawText(text, { x: (width - textWidth) / 2, y, size, font, color: BLACK });
  };

  centerText("ASOSIASI FUTSAL PROVINSI (AFP) SULAWESI SELATAN", height - 48, bold, 12);
  centerText("Sekretariat: Jl. AP Pettarani Makassar | Email: sulsel.afp@gmail.com", height - 65, regular, 8);
  page.drawLine({ start: { x: PAGE_MARGIN, y: height - 78 }, end: { x: width - PAGE_MARGIN, y: height - 78 }, thickness: 2, color: BLACK });
  page.drawLine({ start: { x: PAGE_MARGIN, y: height - 82 }, end: { x: width - PAGE_MARGIN, y: height - 82 }, thickness: 0.75, color: BLACK });
  centerText("SURAT REKOMENDASI", height - 111, bold, 13);

  let cursorY = height - 145;
  const bodyWidth = width - PAGE_MARGIN * 2;
  const drawParagraph = (text: string, font = regular, size = 9, gap = 7) => {
    const lineHeight = size + 4;
    for (const line of wrapText(text, font, size, bodyWidth)) {
      if (cursorY < 165) {
        page = pdf.addPage(PageSizes.A4);
        cursorY = height - PAGE_MARGIN;
      }
      page.drawText(line, { x: PAGE_MARGIN, y: cursorY, size, font, color: DARK_GRAY });
      cursorY -= lineHeight;
    }
    cursorY -= gap;
  };

  const textLines = buildRecommendationPdfTextLines(payload);
  textLines.slice(0, 3).forEach((line) => {
    drawParagraph(line, line.startsWith("Perihal:") ? bold : regular, 9, 3);
  });
  drawParagraph("Dengan hormat,", regular, 9, 7);
  textLines.slice(3, -3).forEach((line) => {
    const isEmphasized = line.startsWith("Nama Kegiatan:") || line.startsWith("Pejabat Pengesah:");
    drawParagraph(line, isEmphasized ? bold : regular, 9, 6);
  });

  if (cursorY < 165) {
    page = pdf.addPage(PageSizes.A4);
    cursorY = height - PAGE_MARGIN;
  }

  const qrSvg = renderToStaticMarkup(createElement(QRCodeSVG, {
    value: payload.verificationUrl,
    size: 256,
    level: "H",
    includeMargin: true,
  }));
  const qrImage = await pdf.embedPng(await svgToPngBytes(qrSvg));
  page.drawLine({ start: { x: PAGE_MARGIN, y: 139 }, end: { x: width - PAGE_MARGIN, y: 139 }, thickness: 0.75, color: BLACK });
  page.drawImage(qrImage, { x: PAGE_MARGIN, y: 42, width: 88, height: 88 });

  let footerY = 119;
  footerY = drawWrappedText(
    page,
    "Dokumen ini diterbitkan secara elektronik oleh AFP Sulsel. Pindai QR Code untuk memeriksa keaslian dan status dokumen.",
    regular,
    8,
    PAGE_MARGIN + 103,
    footerY,
    width - PAGE_MARGIN * 2 - 103,
    11,
  ) - 5;
  footerY = drawWrappedText(page, textLines[textLines.length - 3], regular, 7, PAGE_MARGIN + 103, footerY, width - PAGE_MARGIN * 2 - 103, 10) - 5;
  footerY = drawWrappedText(page, textLines[textLines.length - 2], regular, 7, PAGE_MARGIN + 103, footerY, width - PAGE_MARGIN * 2 - 103, 10) - 5;
  drawWrappedText(page, textLines[textLines.length - 1], regular, 7, PAGE_MARGIN + 103, footerY, width - PAGE_MARGIN * 2 - 103, 10);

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
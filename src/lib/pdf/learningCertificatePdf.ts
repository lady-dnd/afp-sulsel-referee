import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { PDFDocument, PageSizes, rgb, StandardFonts } from "pdf-lib";

export interface LearningCertificatePdfPayload {
  certificateNumber: string;
  verificationToken: string;
  verificationUrl: string;
  recipientName: string;
  courseTitle: string;
  cpdHours: number;
  cpdPoints: number;
  issuedAt: string;
}

function normalizeSvgMarkup(svg: string): string {
  return svg
    .replace(/<svg([^>]*)>/, '<svg$1 xmlns="http://www.w3.org/2000/svg">')
    .replace(/<rect([^>]*)\/?\>/g, '<rect$1></rect>');
}

async function qrToPngBytes(svg: string): Promise<Uint8Array | null> {
  if (typeof document === "undefined" || (typeof process !== "undefined" && process.versions?.node)) return null;
  try {
    const normalized = normalizeSvgMarkup(svg);
    const blob = new Blob([normalized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("QR rendering failed"));
      element.src = url;
    }).finally(() => URL.revokeObjectURL(url));
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, 256, 256);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("QR PNG encoding failed")), "image/png");
    });
    return new Uint8Array(await png.arrayBuffer());
  } catch {
    return null;
  }
}

export async function generateLearningCertificatePdf(payload: LearningCertificatePdfPayload): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [width, height] = PageSizes.A4;
  const page = pdf.addPage([height, width]);
  const navy = rgb(0.055, 0.125, 0.24);
  const gold = rgb(0.72, 0.55, 0.18);
  const black = rgb(0.12, 0.12, 0.12);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);

  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  page.drawRectangle({ x: 24, y: 24, width: pageWidth - 48, height: pageHeight - 48, borderWidth: 2, borderColor: gold });
  page.drawRectangle({ x: 32, y: 32, width: pageWidth - 64, height: pageHeight - 64, borderWidth: 1, borderColor: navy });

  page.drawText("ASOSIASI FUTSAL PROVINSI SULAWESI SELATAN", { x: 170, y: pageHeight - 78, size: 18, font: serifBold, color: navy });
  page.drawText("SERTIFIKAT PENYELESAIAN KURSUS", { x: 255, y: pageHeight - 125, size: 22, font: serifBold, color: navy });
  page.drawText(`Nomor: ${payload.certificateNumber}`, { x: 300, y: pageHeight - 145, size: 9, font: sans, color: black });
  page.drawText("Diberikan kepada", { x: 350, y: 350, size: 11, font: sans, color: black });
  const nameWidth = serifBold.widthOfTextAtSize(payload.recipientName.toUpperCase(), 26);
  page.drawText(payload.recipientName.toUpperCase(), { x: (pageWidth - nameWidth) / 2, y: 316, size: 26, font: serifBold, color: navy });
  const courseWidth = serifBold.widthOfTextAtSize(payload.courseTitle, 13);
  page.drawText(payload.courseTitle, { x: (pageWidth - courseWidth) / 2, y: 278, size: 13, font: serifBold, color: navy });
  page.drawText(`Telah menyelesaikan kursus pembelajaran dengan ${payload.cpdHours} jam dan ${payload.cpdPoints} poin CPD.`, { x: 220, y: 250, size: 10, font: sans, color: black });
  page.drawText(`Makassar, ${payload.issuedAt}`, { x: 330, y: 180, size: 10, font: sans, color: black });
  page.drawText("Ditandatangani secara elektronik", { x: 515, y: 128, size: 7, font: sans, color: black });
  page.drawText("Sekretaris AFP Sulsel", { x: 520, y: 112, size: 9, font: sans, color: navy });

  const qrSvg = renderToStaticMarkup(createElement(QRCodeSVG, {
    value: payload.verificationUrl,
    size: 256,
    level: "H",
    includeMargin: true,
  }));
  const qrBytes = await qrToPngBytes(qrSvg);
  if (qrBytes) {
    const qr = await pdf.embedPng(qrBytes);
    page.drawImage(qr, { x: pageWidth - 155, y: 50, width: 92, height: 92 });
  }

  pdf.setTitle(`Sertifikat Kursus ${payload.recipientName} - AFP Sulsel`);
  pdf.setSubject(`Verifikasi: ${payload.verificationToken}`);
  pdf.setAuthor("Asosiasi Futsal Provinsi Sulawesi Selatan");
  pdf.setKeywords(["AFP Sulsel", "Sertifikat", "CPD", payload.courseTitle, payload.verificationToken]);
  return pdf.save();
}

export async function downloadLearningCertificatePdf(payload: LearningCertificatePdfPayload, filename?: string): Promise<void> {
  if (typeof document === "undefined") throw new Error("Certificate download is only available in a browser.");
  const bytes = await generateLearningCertificatePdf(payload);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || `${payload.certificateNumber.replace(/[^A-Z0-9.-]/gi, "-")}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
}

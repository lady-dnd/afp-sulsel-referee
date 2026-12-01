import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { PDFDocument, PageSizes, rgb, StandardFonts } from "pdf-lib";

export interface CertificatePdfPayload {
  certificateNumber: string;
  certificateType: string;
  recipientName: string;
  recipientRole: string;
  teamName?: string | null;
  achievementLabel?: string | null;
  tournamentName: string;
  issuedAt: string;
  location?: string;
  verificationCode: string;
  verificationUrl?: string;
}

export function generateCertificateNumber(
  year: number,
  eventCode: string,
  certificateType: string,
  sequence: number,
): string {
  const safeEvent = eventCode.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "EVENT";
  const safeType = certificateType.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "CERT";
  return `AFP-SULSEL/${year}/${safeEvent}/${safeType}/${String(sequence).padStart(4, "0")}`;
}

function normalizeSvgMarkup(svg: string): string {
  return svg
    .replace(/<svg([^>]*)>/, '<svg$1 xmlns="http://www.w3.org/2000/svg">')
    .replace(/<rect([^>]*)\/>/g, '<rect$1></rect>');
}

async function svgToPngBytes(svg: string): Promise<Uint8Array> {
  if (typeof document === "undefined") throw new Error("Certificate QR rendering requires a browser.");
  const normalizedSvg = normalizeSvgMarkup(svg);
  const svgBlob = new Blob([normalizedSvg], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const qrImage = new Image();
      qrImage.onload = () => resolve(qrImage);
      qrImage.onerror = () => reject(new Error("Certificate QR image could not be rendered."));
      qrImage.src = svgUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas rendering is unavailable.");
    context.drawImage(image, 0, 0, 512, 512);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("QR PNG encoding failed.")), "image/png");
    });
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function generateTournamentCertificatePdf(
  payload: CertificatePdfPayload,
): Promise<Uint8Array> {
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

  page.drawText("ASOSIASI FUTSAL PROVINSI SULAWESI SELATAN", {
    x: 170,
    y: pageHeight - 78,
    size: 18,
    font: serifBold,
    color: navy,
  });
  page.drawText("AFP SULSEL", {
    x: 354,
    y: pageHeight - 102,
    size: 10,
    font: sans,
    color: gold,
  });
  page.drawText("SERTIFIKAT / PIAGAM PENGHARGAAN", {
    x: 265,
    y: pageHeight - 145,
    size: 24,
    font: serifBold,
    color: navy,
  });
  page.drawText("Nomor: " + payload.certificateNumber, {
    x: 315,
    y: pageHeight - 165,
    size: 9,
    font: sans,
    color: black,
  });

  page.drawText("Diberikan kepada", { x: 350, y: 360, size: 11, font: sans, color: black });
  page.drawText(payload.recipientName.toUpperCase(), {
    x: 220,
    y: 326,
    size: 26,
    font: serifBold,
    color: navy,
  });
  page.drawText(payload.recipientRole, { x: 340, y: 292, size: 12, font: serif, color: gold });
  page.drawText(payload.teamName ? `Tim / Institusi: ${payload.teamName}` : payload.achievementLabel ?? "", {
    x: 260,
    y: 260,
    size: 11,
    font: sans,
    color: black,
  });
  page.drawText(`Turnamen: ${payload.tournamentName}`, {
    x: 260,
    y: 238,
    size: 12,
    font: serifBold,
    color: navy,
  });
  page.drawText(`${payload.location ?? "Makassar"}, ${payload.issuedAt}`, {
    x: 330,
    y: 180,
    size: 10,
    font: sans,
    color: black,
  });

  page.drawText("Ketua Umum AFP Sulsel", { x: 100, y: 95, size: 9, font: sans, color: black });
  page.drawLine({ start: { x: 88, y: 78 }, end: { x: 230, y: 78 }, thickness: 1, color: navy });

  const verificationUrl = payload.verificationUrl
    ?? `https://afpsulsel.id/certificates/verify/${payload.verificationCode}`;
  const hasRealBrowserDocument = typeof document !== "undefined"
    && typeof window !== "undefined"
    && typeof navigator !== "undefined"
    && !navigator.userAgent.toLowerCase().includes("jsdom");
  if (hasRealBrowserDocument) {
    const qrSvg = renderToStaticMarkup(createElement(QRCodeSVG, {
      value: verificationUrl,
      size: 256,
      level: "H",
      includeMargin: true,
    }));
    const qrImage = await pdf.embedPng(await svgToPngBytes(qrSvg));
    page.drawImage(qrImage, { x: pageWidth - 155, y: 50, width: 92, height: 92 });
  }

  pdf.setTitle(`Sertifikat ${payload.recipientName} - AFP Sulsel`);
  pdf.setSubject(`Verifikasi: ${payload.verificationCode}`);
  pdf.setAuthor("Asosiasi Futsal Provinsi Sulawesi Selatan");
  pdf.setKeywords(["AFP Sulsel", "Sertifikat", payload.certificateType, payload.verificationCode]);

  return pdf.save();
}

export async function downloadTournamentCertificatePdf(
  payload: CertificatePdfPayload,
  filename?: string,
): Promise<void> {
  if (typeof document === "undefined") throw new Error("Certificate download is only available in a browser.");
  const bytes = await generateTournamentCertificatePdf(payload);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename ?? `${payload.certificateNumber.replace(/[^A-Z0-9.-]/gi, "-")}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function downloadTournamentCertificateBatch(
  payloads: CertificatePdfPayload[],
): Promise<void> {
  for (const payload of payloads) {
    await downloadTournamentCertificatePdf(payload);
  }
}

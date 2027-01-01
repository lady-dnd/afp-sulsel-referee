import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createContentRouteHead } from "@/lib/route-metadata";

const routes = [
  ["admin.onegate-whatsapp.tsx", "OneGate WhatsApp - AFP Sulsel", "Pengelolaan gateway WhatsApp, koneksi, pengiriman, dan konfigurasi AFP Sulsel."],
  ["admin.onegate-whatsapp.api.tsx", "OneGate WhatsApp API - AFP Sulsel", "Kelola endpoint dan kredensial koneksi WhatsApp AFP Sulsel."],
  ["admin.onegate-whatsapp.device.tsx", "Perangkat OneGate WhatsApp - AFP Sulsel", "Kelola status perangkat pengiriman WhatsApp AFP Sulsel."],
  ["admin.onegate-whatsapp.health.tsx", "Kesehatan OneGate WhatsApp - AFP Sulsel", "Pantau kesehatan koneksi dan layanan WhatsApp AFP Sulsel."],
  ["admin.onegate-whatsapp.logs.tsx", "Log OneGate WhatsApp - AFP Sulsel", "Tinjau log operasional pengiriman WhatsApp AFP Sulsel."],
  ["admin.onegate-whatsapp.messages.tsx", "Pesan OneGate WhatsApp - AFP Sulsel", "Tinjau status pesan dan antrean WhatsApp AFP Sulsel."],
  ["admin.onegate-whatsapp.pairing.tsx", "Pairing OneGate WhatsApp - AFP Sulsel", "Kelola pemasangan perangkat WhatsApp AFP Sulsel."],
  ["admin.onegate-whatsapp.queue.tsx", "Antrean OneGate WhatsApp - AFP Sulsel", "Pantau antrean dan status pengiriman WhatsApp AFP Sulsel."],
  ["admin.onegate-whatsapp.security.tsx", "Keamanan OneGate WhatsApp - AFP Sulsel", "Kelola pengaturan keamanan gateway WhatsApp AFP Sulsel."],
  ["admin.onegate-whatsapp.templates.tsx", "Template OneGate WhatsApp - AFP Sulsel", "Kelola template pesan WhatsApp untuk notifikasi AFP Sulsel."],
  ["admin.quiz-results.tsx", "Analitik Kuis Wasit - AFP Sulsel", "Analisis hasil kuis, performa peserta, dan kualitas soal."],
  ["admin.quiz-packages.tsx", "Paket Kuis Wasit - AFP Sulsel", "Kelola paket materi dan evaluasi untuk pembelajaran wasit."],
  ["admin.quiz-assignments.tsx", "Penugasan Kuis Wasit - AFP Sulsel", "Kelola penugasan kuis dan tenggat evaluasi wasit."],
  ["admin.cpd.tsx", "Administrasi CPD Wasit - AFP Sulsel", "Kelola pendidikan berkelanjutan dan catatan CPD wasit."],
  ["admin.learning-quizzes.tsx", "Kuis Pembelajaran Wasit - AFP Sulsel", "Kelola kuis pembelajaran dan materi untuk wasit."],
  ["admin.video-tests.tsx", "Video Test Wasit - AFP Sulsel", "Kelola bank soal video test dan evaluasi wasit."],
  ["approvals.tsx", "Persetujuan Event - AFP Sulsel", "Tinjau pengajuan event dan kelengkapan persetujuan."],
  ["onboarding.tsx", "Penyelesaian Pendaftaran - AFP Sulsel", "Lengkapi profil dan dokumen pendaftaran AFP Sulsel."],
  ["events.$id.matches.$matchId_.dsp.tsx", "Dokumen DSP Pertandingan - AFP Sulsel", "Tinjau dan kelola dokumen daftar susunan pemain pertandingan."],
  ["events.$id.matches.$matchId_.result.tsx", "Hasil Pertandingan - AFP Sulsel", "Tinjau hasil dan catatan resmi pertandingan futsal."],
  ["referee.cpd.tsx", "Riwayat CPD Wasit - AFP Sulsel", "Tinjau aktivitas pendidikan berkelanjutan dan kredit CPD."],
  ["referee.assessments.tsx", "Penilaian Wasit - AFP Sulsel", "Tinjau penugasan dan hasil penilaian performa wasit."],
  ["referee.assessment.$assignmentId.tsx", "Detail Penilaian Wasit - AFP Sulsel", "Kerjakan dan tinjau penilaian performa dari penugasan wasit."],
  ["referee.quiz.$id.tsx", "Kuis Wasit - AFP Sulsel", "Kerjakan kuis pembelajaran dan evaluasi peraturan futsal."],
] as const;

describe("route metadata contract", () => {
  it("provides complete metadata without placeholder images", () => {
    const head = createContentRouteHead("Judul", "Deskripsi");
    expect(head.meta).toEqual([
      { title: "Judul" },
      { name: "description", content: "Deskripsi" },
      { property: "og:title", content: "Judul" },
      { property: "og:description", content: "Deskripsi" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ]);
    expect(JSON.stringify(head)).not.toContain("og:image");
  });

  it("gives each requested content route a unique title and description", () => {
    const titles = routes.map(([, title]) => title);
    expect(new Set(titles).size).toBe(routes.length);
    for (const [path, title, description] of routes) {
      const source = readFileSync(`${process.cwd()}/src/routes/${path}`, "utf8");
      expect(source).toContain("createContentRouteHead(");
      expect(source).toContain(title);
      expect(source).toContain(description);
    }
  });
});
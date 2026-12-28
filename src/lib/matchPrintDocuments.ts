import type { MatchPlayerCheckinRow } from "@/hooks/useMatchDiscipline";

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

function printDocument(title: string, body: string, landscape = false): string {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
    <style>
      @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 12mm; }
      * { box-sizing: border-box; }
      body { color: #111827; font: 10pt/1.35 Arial, sans-serif; }
      header { border-bottom: 2px solid #111827; margin-bottom: 6mm; padding-bottom: 3mm; text-align: center; }
      h1 { font-size: 15pt; margin: 0 0 2mm; }
      h2 { font-size: 11pt; margin: 5mm 0 2mm; }
      p { margin: 1mm 0; }
      table { border-collapse: collapse; width: 100%; }
      th, td { border: 1px solid #6b7280; padding: 2mm; text-align: left; vertical-align: top; }
      th { background: #f3f4f6; }
      .meta th { white-space: nowrap; }
      .signatures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7mm; margin-top: 12mm; text-align: center; }
      .signature { height: 18mm; border-bottom: 1px solid #111827; }
      .signatures strong, .signatures span { display: block; margin-top: 2mm; }
      .team-block { break-inside: avoid; margin-top: 5mm; }
      .amount { font-size: 15pt; font-weight: 700; }
      tr { break-inside: avoid; }
    </style></head><body>${body}<script>window.onload = () => window.print();</script></body></html>`;
}

export interface MatchCheckinPrintContext {
  eventName: string;
  matchNumber: number;
  matchDate: string;
  kickoffTime: string;
  courtName: string;
  stageRound: string | null;
  teamAName: string;
  teamBName: string;
  referee1: string;
  timekeeper: string;
  matchCommissioner: string;
}

export function generateMatchCheckinPrintHtml(
  context: MatchCheckinPrintContext,
  checkins: MatchPlayerCheckinRow[],
): string {
  const dspRows = checkins.filter((row) => row.dsp_status !== null);
  const renderTeam = (side: MatchPlayerCheckinRow["team_side"], teamName: string) => {
    const rows = dspRows
      .filter((row) => row.team_side === side)
      .sort((left, right) => left.jersey_number - right.jersey_number);
    const present = rows.filter((row) => row.checked_in_at && row.checkin_phase !== "LATE").length;
    const late = rows.filter((row) => row.checked_in_at && row.checkin_phase === "LATE").length;
    return `<section class="team-block"><h2>${escapeHtml(teamName)} · Hadir ${present}/${rows.length} · Terlambat ${late}</h2>
      <table><thead><tr><th>No.</th><th>Pemain DSP</th><th>Posisi</th><th>Status</th><th>Waktu</th><th>Catatan</th></tr></thead><tbody>
      ${
        rows
          .map((row) => {
            const status = !row.checked_in_at
              ? "Belum hadir"
              : row.checkin_phase === "LATE"
                ? "Terlambat"
                : "Hadir pra-laga";
            const checkedAt = row.checked_in_at
              ? new Date(row.checked_in_at).toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "-";
            const note =
              row.checkin_phase === "LATE"
                ? row.late_entry_approved_at
                  ? `Disetujui; menggantikan ${row.late_entry_replaced_player_name ?? "pemain"}`
                  : "Menunggu persetujuan pergantian"
                : "-";
            return `<tr><td>${escapeHtml(row.jersey_number)}</td><td>${escapeHtml(row.player_name)}</td><td>${escapeHtml(row.position)}</td><td>${status}</td><td>${escapeHtml(checkedAt)}</td><td>${escapeHtml(note)}</td></tr>`;
          })
          .join("") || `<tr><td colspan="6">Belum ada pemain DSP.</td></tr>`
      }
      </tbody></table></section>`;
  };
  const body = `<header><p>ASOSIASI FUTSAL PROVINSI SULAWESI SELATAN</p><h1>LAPORAN CHECK-IN PERTANDINGAN</h1><p>${escapeHtml(context.eventName)}</p></header>
    <table class="meta"><tbody>
      <tr><th>Pertandingan</th><td>#${escapeHtml(context.matchNumber)}${context.stageRound ? ` · ${escapeHtml(context.stageRound)}` : ""}</td><th>Tanggal / Kick-off</th><td>${escapeHtml(context.matchDate)} · ${escapeHtml(context.kickoffTime)}</td></tr>
      <tr><th>Lapangan</th><td>${escapeHtml(context.courtName || "-")}</td><th>Tim</th><td>${escapeHtml(context.teamAName)} vs ${escapeHtml(context.teamBName)}</td></tr>
    </tbody></table>
    ${renderTeam("team_a", context.teamAName)}${renderTeam("team_b", context.teamBName)}
    <footer class="signatures">
      <div><div class="signature"></div><strong>Perwakilan ${escapeHtml(context.teamAName)}</strong><span>Nama dan tanda tangan</span></div>
      <div><div class="signature"></div><strong>Perwakilan ${escapeHtml(context.teamBName)}</strong><span>Nama dan tanda tangan</span></div>
      <div><div class="signature"></div><strong>Wasit 1 · ${escapeHtml(context.referee1)}</strong><span>Tanda tangan</span></div>
      <div><div class="signature"></div><strong>Timekeeper · ${escapeHtml(context.timekeeper)}</strong><span>Tanda tangan</span></div>
      <div><div class="signature"></div><strong>Match Commissioner · ${escapeHtml(context.matchCommissioner)}</strong><span>Tanda tangan</span></div>
    </footer>`;
  return printDocument(`Laporan Check-In Match #${context.matchNumber}`, body, true);
}

export interface FineReceiptPrintDetails {
  receiptNumber: string;
  eventName: string;
  matchNumber: number;
  matchDate: string;
  teamName: string;
  playerName: string;
  jerseyNumber: number;
  cardLabel: string;
  amount: number;
  paidAt: string;
  receivedBy: string;
}

export function generateFineReceiptPrintHtml(details: FineReceiptPrintDetails): string {
  const body = `<header><p>ASOSIASI FUTSAL PROVINSI SULAWESI SELATAN</p><h1>KUITANSI PEMBAYARAN DENDA</h1><p>${escapeHtml(details.eventName)}</p></header>
    <table class="meta"><tbody>
      <tr><th>No. Kuitansi</th><td>${escapeHtml(details.receiptNumber)}</td><th>Tanggal</th><td>${escapeHtml(details.paidAt)}</td></tr>
      <tr><th>Pertandingan</th><td>#${escapeHtml(details.matchNumber)} · ${escapeHtml(details.matchDate)}</td><th>Tim</th><td>${escapeHtml(details.teamName)}</td></tr>
      <tr><th>Pemain</th><td>#${escapeHtml(details.jerseyNumber)} · ${escapeHtml(details.playerName)}</td><th>Jenis</th><td>${escapeHtml(details.cardLabel)}</td></tr>
    </tbody></table>
    <h2>Jumlah diterima</h2><p class="amount">Rp ${escapeHtml(details.amount.toLocaleString("id-ID"))}</p>
    <p>Pembayaran denda kartu untuk pertandingan tersebut telah diterima.</p>
    <footer class="signatures"><div><div class="signature"></div><strong>Dibayar oleh</strong></div><div><div class="signature"></div><strong>Diterima oleh · ${escapeHtml(details.receivedBy || "Petugas")}</strong></div><div><div class="signature"></div><strong>Stempel / pengesahan</strong></div></footer>`;
  return printDocument(`Kuitansi Denda ${details.receiptNumber}`, body);
}

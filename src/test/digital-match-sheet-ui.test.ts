import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateFineReceiptPrintHtml, generateMatchCheckinPrintHtml } from "@/lib/matchPrintDocuments";
import type { MatchPlayerCheckinRow } from "@/hooks/useMatchDiscipline";

const root = process.cwd();
const route = readFileSync(`${root}/src/routes/events.$id.matches.$matchId.tsx`, "utf8");
const eventMatches = readFileSync(`${root}/src/components/events/EventMatchesTab.tsx`, "utf8");
const matchCenter = readFileSync(`${root}/src/routes/events.$id.match-center.tsx`, "utf8");
const matchSheetHook = readFileSync(`${root}/src/hooks/useMatchSheet.ts`, "utf8");
const printStyles = readFileSync(`${root}/src/styles.css`, "utf8");
const finalizer = readFileSync(`${root}/src/server/edge/finalize-match-sheet.ts`, "utf8");
const checkinComponent = readFileSync(`${root}/src/components/match/MatchPlayerCheckIn.tsx`, "utf8");

describe("digital match sheet operator and print contracts", () => {
  it("prints an A4 score sheet with both regulation halves and official signatures", () => {
    expect(printStyles).toContain("size: A4 landscape");
    expect(printStyles).toContain("page: match-summary");
    expect(route).toContain('window.addEventListener("beforeprint", fitToOneLandscapePage)');
    expect(route).toContain("getOnePagePrintScale(contentHeight, availableHeight)");
    expect(route).toContain("match.incidents.map((incident) => (");
    expect(printStyles).toContain("page: match-summary");
    expect(route).toContain("className=\"official-match-print\"");
    expect(route).toContain("className=\"match-print-upper\"");
    expect(route).toContain("className=\"match-print-lineups\"");
    expect(route).toContain("AFP SULAWESI SELATAN");
    expect(route).toContain("Skor per Babak");
    expect(route).toContain("firstHalfScore.scoreA");
    expect(route).toContain("secondHalfScore.scoreB");
    expect(route).toContain("extraTime1Score.scoreA");
    expect(route).toContain("penaltyShootoutScore.scoreA");
    expect(route).toContain("Susunan Pemain DSP");
    expect(route).toContain('["Wasit 1", match.referee_1]');
    expect(route).toContain('["Wasit 2", match.referee_2]');
    expect(route).toContain('["Pengawas Pertandingan", match.match_commissioner]');
    expect(route).toContain('["Timekeeper", match.timekeeper]');
    expect(route).toContain('["Kapten Tim A"');
    expect(printStyles).toContain("body:has(.official-match-print) *");
    expect(printStyles).toContain(".match-print-incidents thead");
    expect(printStyles).toContain(".match-print-period-scores thead");
    expect(printStyles).toContain("grid-template-columns: repeat(5, minmax(0, 1fr))");
    expect(route).toContain("match-print-period-scores match-print-lineup-table");
  });

  it("requires client confirmation and authorizes only lead referee or regional admin server-side", () => {
    expect(route).toContain("const canFinalize = isLeadReferee || isEventAdmin;");
    expect(route).toContain("window.confirm(\"Finalisasi akan mengunci skor dan log kejadian. Lanjutkan?\")");
    expect(finalizer).toContain("if (!isLeadReferee && !isProvincialAdmin && !isRegionalAdmin)");
    expect(finalizer).toContain('"finalize_digital_match_sheet"');
    expect(finalizer).toContain("_match_id: matchId");
    expect(finalizer).toContain("_actor_id: caller.user.id");
    expect(finalizer).toContain("_notes: notes || null");
    expect(finalizer).toContain("KNOCKOUT_MATCH_REQUIRES_WINNER");
    expect(finalizer).toContain("Skor babak gugur harus menentukan pemenang sebelum difinalisasi");
  });

  it("keeps quick incident actions touch-sized and supports inline team/player selection", () => {
    expect(route).toContain("min-h-12 justify-start");
    expect(route).toContain("Pilih tim");
    expect(route).toContain("Pemain terbaru untuk");
    expect(route).toContain("getMaximumIncidentMinute(match.current_period)");
    expect(route).toContain('"bg-destructive text-destructive-foreground"');
  });

  it("links schedules and match center cards to the digital sheet", () => {
    expect(eventMatches).toContain("/matches/${match.id}");
    expect(matchCenter).toContain("/matches/${match.id}");
    expect(matchCenter).toContain("eventId={eventId}");
  });

  it("isolates incident and fine state and gates DSP saving", () => {
    expect(route).toContain("changeIncidentTeam");
    expect(route).toContain("resetIncidentPlayer();");
    expect(route).toContain("receiptNumbers[fine.id]");
    expect(route).toContain("paidDates[fine.id]");
    expect(route).toContain("<MatchLineupEditor");
    expect(route).toContain("readOnly={!canManageDsp || isLocked}");
    expect(route).not.toContain("saveLineups");
    expect(route).toContain("fine.payment_status === \"UNPAID\" && canSettleFines");
    expect(route).toContain("Cetak Kuitansi Denda");
    expect(route).toContain("generateFineReceiptPrintHtml");
    expect(checkinComponent).toContain("Cetak Laporan Check-In");
    expect(matchSheetHook).toContain("officialIds.length > 0");
  });

  it("loads match center incidents in one event-level query and filters the list", () => {
    expect(matchCenter).toContain("usePublicMatchCenter(eventId)");
    expect(matchSheetHook).toContain('.in("match_id", matchIds)');
    expect(matchSheetHook).toContain("public-match-center-${eventId}");
    expect(matchCenter).toContain('value="scheduled"');
    expect(matchCenter).toContain('value="completed"');
    expect(matchCenter).toContain('aria-label="Filter kategori"');
    expect(matchCenter).toContain('aria-label="Filter tanggal pertandingan"');
    expect(matchCenter).toContain("Belum ada pertandingan yang sedang berlangsung.");
  });

  it("offers incident correction and deletion only for unlocked match operators", () => {
    expect(route).toContain("useUpdateMatchIncident");
    expect(route).toContain("aria-label={`Koreksi");
    expect(route).toContain("aria-label={`Hapus");
    expect(route).toContain("canOperate && !isLocked");
    expect(route).toContain("Hapus kejadian ini dari log pertandingan?");
  });

  it("generates isolated, escaped check-in and fine receipt print documents", () => {
    const report = generateMatchCheckinPrintHtml({
      eventName: "Cup <Sulsel>",
      matchNumber: 8,
      matchDate: "2026-12-29",
      kickoffTime: "09:00",
      courtName: "GOR A",
      stageRound: "Final",
      teamAName: "Tim A",
      teamBName: "Tim B",
      referee1: "Wasit 1",
      timekeeper: "Timekeeper",
      matchCommissioner: "Komisaris",
    }, [{
      team_side: "team_a",
      dsp_status: "STARTER",
      player_name: "Pemain <A>",
      jersey_number: 10,
      position: "PIVOT",
      checked_in_at: null,
      checkin_phase: null,
      late_entry_approved_at: null,
      late_entry_replaced_player_name: null,
    } as unknown as MatchPlayerCheckinRow]);
    const receipt = generateFineReceiptPrintHtml({
      receiptNumber: "KWT-008",
      eventName: "Cup",
      matchNumber: 8,
      matchDate: "2026-12-29",
      teamName: "Tim A",
      playerName: "Pemain A",
      jerseyNumber: 10,
      cardLabel: "Kartu Kuning",
      amount: 50000,
      paidAt: "2026-12-29",
      receivedBy: "Petugas",
    });

    expect(report).toContain("LAPORAN CHECK-IN PERTANDINGAN");
    expect(report).toContain("Belum hadir");
    expect(report).toContain("Pemain &lt;A&gt;");
    expect(report).not.toContain("Pemain <A>");
    expect(receipt).toContain("KUITANSI PEMBAYARAN DENDA");
    expect(receipt).not.toContain("LEMBAR PERTANDINGAN FUTSAL");
  });
});
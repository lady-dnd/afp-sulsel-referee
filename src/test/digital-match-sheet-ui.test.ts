import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const route = readFileSync(`${root}/src/routes/events.$id.matches.$matchId.tsx`, "utf8");
const printStyles = readFileSync(`${root}/src/styles.css`, "utf8");
const finalizer = readFileSync(`${root}/src/server/edge/finalize-match-sheet.ts`, "utf8");

describe("digital match sheet operator and print contracts", () => {
  it("prints an A4 score sheet with both regulation halves and official signatures", () => {
    expect(printStyles).toContain("size: A4 portrait");
    expect(route).toContain("className=\"official-match-print\"");
    expect(route).toContain("AFP SULAWESI SELATAN");
    expect(route).toContain("Skor per Babak");
    expect(route).toContain("firstHalfScore.scoreA");
    expect(route).toContain("secondHalfScore.scoreB");
    expect(route).toContain('["Wasit 1", match.referee_1]');
    expect(route).toContain('["Wasit 2", match.referee_2]');
    expect(route).toContain('["Pengawas Pertandingan", match.match_commissioner]');
    expect(printStyles).toContain("body:has(.official-match-print) *");
    expect(printStyles).toContain(".match-print-incidents thead");
  });

  it("requires client confirmation and authorizes only lead referee or regional admin server-side", () => {
    expect(route).toContain("const canFinalize = isLeadReferee || isEventAdmin;");
    expect(route).toContain("window.confirm(\"Finalisasi akan mengunci skor dan log kejadian. Lanjutkan?\")");
    expect(finalizer).toContain("if (!isLeadReferee && !isProvincialAdmin && !isRegionalAdmin)");
    expect(finalizer).toContain('"finalize_digital_match_sheet"');
    expect(finalizer).toContain("_match_id: matchId");
    expect(finalizer).toContain("_actor_id: caller.user.id");
    expect(finalizer).toContain("_notes: notes || null");
  });

  it("keeps quick incident actions touch-sized and supports inline team/player selection", () => {
    expect(route).toContain("min-h-12 justify-start");
    expect(route).toContain("Pilih tim");
    expect(route).toContain("Pemain terbaru untuk");
    expect(route).toContain("getMaximumIncidentMinute(match.current_period)");
    expect(route).toContain('"bg-destructive text-destructive-foreground"');
  });
});
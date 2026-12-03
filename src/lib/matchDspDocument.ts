import type { TournamentOfficialRole } from "@/lib/tournamentRegistration";

export interface DspPlayerRow {
  lineup_id: string;
  player_id: string;
  jersey_number: number;
  player_name: string;
  lineup_role: "STARTER" | "SUBSTITUTE";
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  is_captain: boolean;
}

export interface DspTeamOfficial {
  role: TournamentOfficialRole;
  full_name: string;
  license_type: string | null;
  license_number: string | null;
  phone: string;
}

export interface DspTeamSection {
  id: string;
  name: string;
  jersey_color: string | null;
  manager_name: string | null;
  lineup: DspPlayerRow[];
  officials: DspTeamOfficial[];
}

export interface MatchDspOfficialDocument {
  match: {
    id: string;
    match_number: number;
    match_date: string;
    kickoff_time: string;
    scheduled_kickoff: string;
    court_name: string;
    stage_round: string;
    status: string;
  };
  event: {
    id: string;
    name: string;
    location: string;
  };
  category: {
    id: string;
    name: string;
    gender: string;
    match_duration_minutes: number;
  };
  officials_match: {
    referee_1: string;
    referee_2: string;
    referee_3: string;
    timekeeper: string;
    match_commissioner: string;
  };
  team_a: DspTeamSection;
  team_b: DspTeamSection;
}

export function validateFutsalDspCompliance(team: DspTeamSection): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];
  const starters = team.lineup.filter((player) => player.lineup_role === "STARTER");
  const substitutes = team.lineup.filter((player) => player.lineup_role === "SUBSTITUTE");
  const starterGoalkeepers = starters.filter((player) => player.position === "GK");
  const captains = team.lineup.filter((player) => player.is_captain);
  const headCoach = team.officials.find((official) => official.role === "HEAD_COACH");
  const license = headCoach?.license_type?.toLocaleLowerCase() ?? "";

  if (starters.length !== 5) errors.push(`${team.name}: Tepat 5 pemain starter diperlukan (saat ini ${starters.length}).`);
  if (starterGoalkeepers.length !== 1) errors.push(`${team.name}: Wajib memiliki tepat 1 penjaga gawang (GK) pada starter.`);
  if (substitutes.length > 9) errors.push(`${team.name}: Pemain cadangan maksimal 9 orang (saat ini ${substitutes.length}).`);
  if (captains.length !== 1) errors.push(`${team.name}: Wajib menetapkan tepat 1 kapten tim.`);
  if (!headCoach) {
    errors.push(`${team.name}: Wajib mencantumkan Pelatih Kepala di bangku cadangan.`);
  } else if (!license.includes("afc") && !license.includes("nasional")) {
    errors.push(`${team.name}: Lisensi Pelatih Kepala harus berlisensi AFC atau Nasional.`);
  }

  return { isValid: errors.length === 0, errors };
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function renderTeamTable(team: DspTeamSection): string {
  const starters = team.lineup.filter((player) => player.lineup_role === "STARTER");
  const substitutes = team.lineup.filter((player) => player.lineup_role === "SUBSTITUTE");
  const renderPlayer = (player: DspPlayerRow, role: string) => `
    <tr>
      <td class="number">#${escapeHtml(player.jersey_number)}</td>
      <td>${escapeHtml(player.player_name)}${player.is_captain ? " (C)" : ""}</td>
      <td class="center">${escapeHtml(player.position)}</td>
      <td class="center">${role}</td>
    </tr>`;
  const officialRows = team.officials.map((official) => `
    <tr>
      <td>${escapeHtml(official.role.replaceAll("_", " "))}</td>
      <td>${escapeHtml(official.full_name)}</td>
      <td>${escapeHtml(official.license_type ?? "-")}</td>
      <td>${escapeHtml(official.license_number ?? "-")}</td>
    </tr>`).join("");

  return `
    <section class="team">
      <h2>${escapeHtml(team.name)}${team.jersey_color ? ` (${escapeHtml(team.jersey_color)})` : ""}</h2>
      <table>
        <thead><tr><th>No.</th><th>Nama Pemain</th><th>Posisi</th><th>Peran</th></tr></thead>
        <tbody>
          <tr class="section-row"><th colspan="4">STARTER (5)</th></tr>
          ${starters.map((player) => renderPlayer(player, "Starter")).join("")}
          <tr class="section-row"><th colspan="4">CADANGAN (Maks. 9)</th></tr>
          ${substitutes.map((player) => renderPlayer(player, "Cadangan")).join("")}
        </tbody>
      </table>
      <h3>Ofisial di Bangku Cadangan</h3>
      <table><thead><tr><th>Peran</th><th>Nama</th><th>Lisensi</th><th>No. Lisensi</th></tr></thead><tbody>${officialRows}</tbody></table>
      <p class="captain-signature">Kapten/Manajer: ${escapeHtml(team.manager_name ?? "")}</p>
    </section>`;
}

export function generateDspPrintHtml(document: MatchDspOfficialDocument): string {
  const match = document.match;
  const officials = document.officials_match;
  return `<!doctype html>
  <html><head><meta charset="utf-8">
    <title>DSP Resmi - Match #${escapeHtml(match.match_number)} - AFP Sulsel</title>
    <style>
      @page { size: A4 landscape; margin: 9mm; }
      body { font: 10px Arial, sans-serif; color: #111827; }
      .header { text-align: center; border-bottom: 2px solid #111827; margin-bottom: 8px; padding-bottom: 6px; }
      .header h1, .header h2, .header p { margin: 2px; }
      .meta { width: 100%; margin-bottom: 8px; }
      .teams { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .team { border: 1px solid #111827; padding: 6px; break-inside: avoid; }
      .team h2 { margin: 0 0 5px; background: #e5e7eb; padding: 5px; text-align: center; font-size: 13px; }
      .team h3 { margin: 7px 0 3px; font-size: 10px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #9ca3af; padding: 3px; text-align: left; }
      th { background: #f3f4f6; }
      .section-row th { background: #e5e7eb; }
      .number, .center { text-align: center; }
      .signatures { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-top: 20px; text-align: center; }
      .signature { min-height: 52px; border-bottom: 1px solid #111827; margin-bottom: 3px; }
      .signature-box { break-inside: avoid; }
      .captain-signature { margin-bottom: 0; font-size: 9px; }
    </style></head>
    <body>
      <header class="header">
        <h1>ASOSIASI FUTSAL PROVINSI SULAWESI SELATAN</h1>
        <h2>DAFTAR SUSUNAN PEMAIN &amp; OFISIAL (DSP)</h2>
        <p>${escapeHtml(document.event.name)} · ${escapeHtml(document.category.name)}</p>
      </header>
      <table class="meta"><tbody>
        <tr><th>No. Match</th><td>#${escapeHtml(match.match_number)}</td><th>Hari/Tanggal</th><td>${escapeHtml(match.match_date)} ${escapeHtml(match.kickoff_time)}</td><th>Lapangan</th><td>${escapeHtml(match.court_name)}</td><th>Babak</th><td>${escapeHtml(match.stage_round)}</td></tr>
        <tr><th>Wasit 1</th><td>${escapeHtml(officials.referee_1)}</td><th>Wasit 2</th><td>${escapeHtml(officials.referee_2)}</td><th>Pengawas</th><td colspan="3">${escapeHtml(officials.match_commissioner)}</td></tr>
      </tbody></table>
      <main class="teams">${renderTeamTable(document.team_a)}${renderTeamTable(document.team_b)}</main>
      <footer class="signatures">
        <div class="signature-box"><div class="signature"></div>Kapten/Manajer ${escapeHtml(document.team_a.name)}</div>
        <div class="signature-box"><div class="signature"></div>Kapten/Manajer ${escapeHtml(document.team_b.name)}</div>
        <div class="signature-box"><div class="signature"></div>Wasit 1</div>
        <div class="signature-box"><div class="signature"></div>Wasit 2</div>
        <div class="signature-box"><div class="signature"></div>Pengawas Pertandingan / Match Commissioner</div>
      </footer>
      <script>window.onload = () => window.print();</script>
    </body></html>`;
}
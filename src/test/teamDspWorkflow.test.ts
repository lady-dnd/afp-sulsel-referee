import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const migration = readFileSync(`${root}/database/migrations/0070_match_lineup_manager_rpc_and_organization_matches.sql`, "utf8");
const lineupEditor = readFileSync(`${root}/src/components/match/MatchLineupEditor.tsx`, "utf8");
const organizationTab = readFileSync(`${root}/src/components/organization/OrganizationMatchesTab.tsx`, "utf8");
const dspRoute = readFileSync(`${root}/src/routes/events.$id.matches.$matchId_.dsp.tsx`, "utf8");
const resultRoute = readFileSync(`${root}/src/routes/events.$id.matches.$matchId_.result.tsx`, "utf8");
const repairMigration = readFileSync(`${root}/database/migrations/0071_repair_match_team_lineup_editor_previous.sql`, "utf8");
const tournamentFlowMigration = readFileSync(`${root}/database/migrations/0072_tournament_jersey_roster_dsp_checkin.sql`, "utf8");
const matchRoute = readFileSync(`${root}/src/routes/events.$id.matches.$matchId.tsx`, "utf8");
const kickoffReadiness = readFileSync(`${root}/src/lib/matchKickoffReadiness.ts`, "utf8");

describe("team DSP and organization match workflow", () => {
  it("defines atomic per-team lineup RPC and direct-write revoke", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.save_match_team_lineup_rpc");
    expect(migration).toContain("DELETE FROM public.match_lineups WHERE match_id = p_match_id AND team_id = p_team_id");
    expect(migration).toContain("REVOKE INSERT, UPDATE, DELETE ON TABLE public.match_lineups FROM authenticated");
  });

  it("validates captain and approved locked roster rules", () => {
    expect(migration).toContain("Tepat 1 kapten diperlukan");
    expect(migration).toContain("Tim belum disahkan dan roster belum dikunci");
  });

  it("protects opponent lineup and phone in official DSP document", () => {
    expect(migration).toContain("get_match_dsp_official_document_rpc");
    expect(migration).toContain("v_managed_team_id = v_home.id");
    expect(migration).toContain("'phone', CASE WHEN v_is_official THEN official_row.phone ELSE NULL END");
  });

  it("renders lineup choices and organization match tabs", () => {
    expect(lineupEditor).toContain("Starter");
    expect(lineupEditor).toContain("Cadangan");
    expect(lineupEditor).toContain("Tidak dibawa");
    expect(lineupEditor).toContain("Kirim DSP");
    expect(lineupEditor).toContain("canApproveEmergencyGoalkeeper");
    expect(organizationTab).toContain("Akan Datang");
    expect(organizationTab).toContain("Hasil");
  });

  it("repairs the previous-lineup aggregation without an aggregate GROUP BY error", () => {
    expect(repairMigration).toContain("SELECT prior_match.id");
    expect(repairMigration).toContain("FROM public.match_lineups AS lineup_row");
    expect(repairMigration).toContain("ORDER BY prior_match.scheduled_kickoff DESC");
  });

  it("provides protected DSP and result routes", () => {
    expect(dspRoute).toContain("ProtectedRoute");
    expect(dspRoute).toContain("manajer_klub");
    expect(dspRoute).toContain("official_sekolah");
    expect(resultRoute).toContain("ProtectedRoute");
  });

  it("keeps one DSP editor and shares DSP-only kickoff readiness", () => {
    expect(matchRoute).not.toContain("Simpan DSP");
    expect(matchRoute).toContain("<MatchLineupEditor");
    expect(matchRoute).toContain("getMatchKickoffReadiness");
    expect(kickoffReadiness).toContain("row.dsp_status !== null");
    expect(kickoffReadiness).toContain('row.checkin_phase !== "LATE"');
  });

  it("locks tournament jersey assignments and preserves roster row identities", () => {
    expect(tournamentFlowMigration).toContain("event_player_jersey_locks_event_player_key UNIQUE (event_id, player_id)");
    expect(tournamentFlowMigration).toContain("event_player_jersey_locks_team_number_key UNIQUE (team_id, jersey_number)");
    expect(tournamentFlowMigration).toContain("JERSEY_NUMBER_LOCKED");
    expect(tournamentFlowMigration).toContain("SET jersey_number = (entry.value->>'jersey_number')::integer");
    expect(tournamentFlowMigration).toContain("ROSTER_PLAYER_ALREADY_CHECKED_IN");
  });

  it("scopes discipline to the match event and audits DSP-driven check-in cancellation", () => {
    expect(tournamentFlowMigration).toContain("v_yellow_count >= 2");
    expect(tournamentFlowMigration).toContain("prior_match.event_id = v_match.event_id");
    expect(tournamentFlowMigration).toContain("DSP diubah: pemain dikeluarkan dari susunan.");
    expect(tournamentFlowMigration).toContain("'dsp_submitted'");
  });
});

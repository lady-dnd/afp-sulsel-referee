import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizePlayerCheckinCode } from "@/lib/playerCheckIn";
import { getMatchKickoffReadiness, type KickoffCheckinRow } from "@/lib/matchKickoffReadiness";

const root = process.cwd();
const migration = readFileSync(`${root}/database/migrations/0053_match_player_checkin.sql`, "utf8");
const enhancements = readFileSync(
  `${root}/database/migrations/0065_match_player_checkin_enhancements.sql`,
  "utf8",
);
const supabaseEnhancements = readFileSync(
  `${root}/supabase/migrations/20261227180000_match_player_checkin_enhancements.sql`,
  "utf8",
);
const kickoffGate = readFileSync(
  `${root}/database/migrations/0073_match_kickoff_goalkeeper_gate.sql`,
  "utf8",
);
const supabaseKickoffGate = readFileSync(
  `${root}/supabase/migrations/20261229130000_0073_match_kickoff_goalkeeper_gate.sql`,
  "utf8",
);
const matchRoute = readFileSync(`${root}/src/routes/events.$id.matches.$matchId.tsx`, "utf8");
const disciplineHook = readFileSync(`${root}/src/hooks/useMatchDiscipline.ts`, "utf8");
const checkinComponent = readFileSync(
  `${root}/src/components/match/MatchPlayerCheckIn.tsx`,
  "utf8",
);
const qrScanner = readFileSync(`${root}/src/components/admin/QRScanner.tsx`, "utf8");

describe("match kickoff readiness", () => {
  const rows: KickoffCheckinRow[] = [
    ...Array.from({ length: 5 }, (_, index) => ({
      team_side: "team_a" as const,
      dsp_status: "STARTER" as const,
      checked_in_at: `2026-12-29T09:0${index}:00Z`,
      position: index === 0 ? "GK" : "FLANK",
    })),
    ...Array.from({ length: 5 }, (_, index) => ({
      team_side: "team_b" as const,
      dsp_status: "STARTER" as const,
      checked_in_at: `2026-12-29T09:1${index}:00Z`,
      position: index === 0 ? "GK" : "PIVOT",
    })),
  ];

  it("requires five checked-in DSP players and a checked-in match goalkeeper per team", () => {
    const withoutKeeper = rows.map((row) =>
      row.team_side === "team_a" ? { ...row, position: "FLANK" } : row,
    );
    const blocked = getMatchKickoffReadiness(withoutKeeper);
    expect(blocked.teamA.checkedIn).toBe(5);
    expect(blocked.teamA.goalkeepersCheckedIn).toBe(0);
    expect(blocked.isReady).toBe(false);

    const replacementKeeper = withoutKeeper.map((row, index) =>
      row.team_side === "team_a" && index === 1 ? { ...row, position: "GK" } : row,
    );
    const ready = getMatchKickoffReadiness(replacementKeeper);
    expect(ready.teamA.goalkeepersCheckedIn).toBe(1);
    expect(ready.isReady).toBe(true);
  });

  it("does not count non-DSP or unchecked-in players", () => {
    const incomplete = [
      ...rows.slice(0, 4),
      { ...rows[4], dsp_status: null, position: "GK" },
      ...rows.slice(5),
    ];
    const readiness = getMatchKickoffReadiness(incomplete);
    expect(readiness.teamA.checkedIn).toBe(4);
    expect(readiness.teamA.isReady).toBe(false);
  });

  it("requires the checked-in goalkeeper to be a starter", () => {
    const substituteKeeper = rows.map((row, index) =>
      row.team_side === "team_a" && index === 0 ? { ...row, dsp_status: "SUBSTITUTE" as const } : row,
    );
    const readiness = getMatchKickoffReadiness(substituteKeeper);
    expect(readiness.teamA.goalkeepersCheckedIn).toBe(0);
    expect(readiness.isReady).toBe(false);
  });

  it("does not add late arrivals to the pre-match kickoff count", () => {
    const withLateArrival = [
      ...rows,
      { ...rows[0], checkin_phase: "LATE" as const },
    ];
    const readiness = getMatchKickoffReadiness(withLateArrival);
    expect(readiness.teamA.checkedIn).toBe(5);
    expect(readiness.isReady).toBe(true);
  });
});

describe("match player check-in contract", () => {
  it("accepts player ID codes from the card QR URL and rejects unrelated QR payloads", () => {
    expect(normalizePlayerCheckinCode("AFP-PL-2026-00001")).toBe("AFP-PL-2026-00001");
    expect(
      normalizePlayerCheckinCode("https://example.test/players/verify/AFP-PL-2026-00001"),
    ).toBe("AFP-PL-2026-00001");
    expect(normalizePlayerCheckinCode("https://example.test/verify/AFP-PL-2026-00001")).toBe(
      "AFP-PL-2026-00001",
    );
    expect(normalizePlayerCheckinCode("https://example.test/players/verify/AFP-PL-2026-00001/?source=qr")).toBe(
      "AFP-PL-2026-00001",
    );
    expect(normalizePlayerCheckinCode("https://example.test/players/AFP-PL-2026-00001")).toBeNull();
    expect(normalizePlayerCheckinCode("not-a-player-code")).toBeNull();
  });

  it("keeps check-in rows private and limits writes to authenticated RPC callers", () => {
    expect(migration).toContain(
      "ALTER TABLE public.match_player_checkins ENABLE ROW LEVEL SECURITY",
    );
    expect(migration).toContain(
      "REVOKE ALL ON TABLE public.match_player_checkins FROM PUBLIC, anon, authenticated",
    );
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.check_in_match_player_rpc(uuid, text) TO authenticated",
    );
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION public.check_in_match_player_rpc(uuid, text) FROM PUBLIC, anon",
    );
    expect(migration).toContain("SET search_path = public");
    expect(migration).toContain("ON CONFLICT (match_id, player_id) DO NOTHING");
    expect(migration).toContain(
      "CONSTRAINT uq_match_player_checkins_match_roster UNIQUE (match_id, roster_id)",
    );
    expect(migration).toContain(
      "CONSTRAINT uq_match_player_checkins_match_player UNIQUE (match_id, player_id)",
    );
  });

  it("requires the assigned match role, a verified eligible player, and an approved locked team", () => {
    expect(migration).toContain("public.has_role(v_actor, 'wasit'::public.app_role)");
    expect(migration).toContain("public.is_admin_provinsi(v_actor)");
    expect(migration).toContain("public.is_same_region(v_actor, v_region_id)");
    expect(migration).toContain("team_row.status::text = 'OFFICIALLY_APPROVED'");
    expect(migration).toContain("team_row.roster_locked");
    expect(migration).toContain("roster_row.screening_status::text = 'ELIGIBLE'");
    expect(migration).toContain("player_row.verification_status::text = 'verified'");
    expect(migration).toContain("v_match.status_code::text NOT IN ('scheduled', 'in_progress')");
  });

  it("connects QR scanning to the assigned-operator match sheet", () => {
    expect(matchRoute).toContain(
      '{canOperate && <TabsTrigger value="checkin">Check-in Pemain</TabsTrigger>}',
    );
    expect(matchRoute).toContain("<MatchPlayerCheckIn");
    expect(matchRoute).toContain(
      'isCheckInOpen={match.status === "scheduled"}',
    );
    expect(checkinComponent).toContain("<QRScanner");
    expect(checkinComponent).toContain("useCheckInMatchPlayer(matchId)");
    expect(checkinComponent).toContain("useMatchPlayerCheckins(matchId)");
  });

  it("includes event organizers and match commissioners in check-in authorization", () => {
    expect(enhancements).toContain("match_row.match_commissioner_id = p_actor");
    expect(enhancements).toContain("event_row.organizer_user_id");
    expect(enhancements).toContain("'panitia'::public.app_role");
    expect(enhancements).toContain("get_match_player_checkin_roster_details_rpc");
  });

  it("rejects players outside the DSP and reports actionable eligibility reasons", () => {
    for (const reason of [
      "WRONG_MATCH_TEAM",
      "PLAYER_UNVERIFIED",
      "TEAM_NOT_APPROVED",
      "ROSTER_NOT_LOCKED",
      "SCREENING_FAILED",
      "UNPAID_FINE",
      "SUSPENDED",
      "NOT_IN_DSP",
      "ALREADY_CHECKED_IN",
    ]) {
      expect(enhancements).toContain(reason);
    }
    expect(enhancements).toContain("'photo_url'");
    expect(enhancements).toContain("'dsp_status'");
    expect(enhancements).toContain("'unpaid_fine_amount'");
  });

  it("audits undo operations and blocks kickoff below five active DSP check-ins per team", () => {
    expect(enhancements).toContain("match_player_checkin_audit");
    expect(enhancements).toContain("'UNDO'");
    expect(enhancements).toContain("CHECKIN_MINIMUM_NOT_MET");
    expect(enhancements).toContain("v_home_count < 5 OR v_away_count < 5");
  });

  it("keeps the Supabase migration mirror byte-for-byte aligned", () => {
    expect(supabaseEnhancements).toBe(enhancements);
  });

  it("renders persistent scan results and grouped roster controls", () => {
    expect(checkinComponent).toContain("CheckinResultCard");
    expect(checkinComponent).toContain("Belum di DSP");
    expect(checkinComponent).toContain("Filter kehadiran");
    expect(checkinComponent).toContain("useUndoMatchPlayerCheckin");
  });

  it("supports repeated QR and Code 128 scans using a unique scanner container", () => {
    expect(qrScanner).toContain("useId()");
    expect(qrScanner).toContain("Html5QrcodeSupportedFormats.QR_CODE");
    expect(qrScanner).toContain("Html5QrcodeSupportedFormats.CODE_128");
    expect(qrScanner).toContain("continuous = false");
    expect(qrScanner).toContain("now - lastScan.current.at < 1600");
    expect(checkinComponent).toContain("continuous");
  });

  it("requires fresh five-per-team check-in counts before enabling kickoff", () => {
    expect(matchRoute).toContain("const refreshedRoster = await checkinRoster.refetch();");
    expect(matchRoute).toContain("getMatchKickoffReadiness(refreshedRoster.data)");
    expect(matchRoute).toContain("|| !kickoffReadiness.isReady");
    expect(matchRoute).toContain("Kickoff diblokir");
  });

  it("enforces an attending match goalkeeper and freezes lineup/check-in writes after kickoff", () => {
    expect(kickoffGate).toContain("position::text = 'GK'");
    expect(kickoffGate).toContain("CHECKIN_GOALKEEPER_NOT_MET");
    expect(kickoffGate).toContain("MATCH_EMERGENCY_GK_REQUIRES_REFEREE_1");
    expect(kickoffGate).toContain("v_actor = v_referee_1_id");
    expect(kickoffGate).toContain("MATCH_EMERGENCY_GK_REQUIRES_REFEREE_1");
    expect(kickoffGate).toContain("prevent_match_lineup_and_checkin_changes_after_kickoff");
    expect(kickoffGate).toContain("MATCH_CHECKIN_LOCKED");
    expect(kickoffGate).toContain("MATCH_LINEUP_LOCKED");
    expect(kickoffGate).toContain("FOR UPDATE");
    expect(supabaseKickoffGate).toBe(kickoffGate);
  });

  it("uses match lineup positions and refreshes check-in readiness after a DSP save", () => {
    expect(disciplineHook).toContain('.from("match_lineups")');
    expect(disciplineHook).toContain("positionByPlayerId.get(row.player_id) ?? row.position");
    expect(disciplineHook).toContain('queryKey: ["match-player-checkins", matchId]');
  });

  it("keeps late scans pending until an audited official approval", () => {
    expect(kickoffGate).toContain("checkin_phase text NOT NULL DEFAULT 'PRE_MATCH'");
    expect(kickoffGate).toContain("'LATE_ENTRY_APPROVED'");
    expect(kickoffGate).toContain("approve_late_match_player_entry_rpc");
    expect(kickoffGate).toContain("CHECKIN_PREVIOUSLY_REVERSED");
    expect(kickoffGate).toContain("v_already_checked_in OR v_checkin.checkin_phase = 'LATE'");
    expect(kickoffGate).toContain("NOT coalesce((");
    expect(kickoffGate).toContain("LATE_ENTRY_INELIGIBLE");
    expect(kickoffGate).toContain("p_replaced_player_id uuid");
    expect(kickoffGate).toContain("LATE_ENTRY_REPLACEMENT_REQUIRED");
    expect(kickoffGate).toContain("late_entry_replaced_player_id");
    expect(kickoffGate).toContain("outgoing_checkin.checkin_phase = 'PRE_MATCH'");
    expect(matchRoute).toContain('isLateCheckInOpen={match.status === "in_progress"}');
    expect(matchRoute).toContain("playersClearedForIncidents.has(lineup.player_id)");
    expect(matchRoute).toContain("substitutedOutPlayerIds.has(row.player_id)");
    expect(checkinComponent).toContain("Sahkan pergantian");
    expect(checkinComponent).toContain("Pilih pemain keluar");
    expect(checkinComponent).toContain("entry.late_entry_replaced_player_id === candidate.player_id");
    expect(checkinComponent).toContain("isLateCheckInOpen");
    expect(supabaseKickoffGate).toBe(kickoffGate);
  });
});

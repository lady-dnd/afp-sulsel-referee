import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizePlayerCheckinCode } from "@/lib/playerCheckIn";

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
const matchRoute = readFileSync(`${root}/src/routes/events.$id.matches.$matchId.tsx`, "utf8");
const checkinComponent = readFileSync(
  `${root}/src/components/match/MatchPlayerCheckIn.tsx`,
  "utf8",
);
const qrScanner = readFileSync(`${root}/src/components/admin/QRScanner.tsx`, "utf8");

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
      'isCheckInOpen={match.status === "scheduled" || match.status === "in_progress"}',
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

  it("supports repeated QR Code scans using a unique scanner container", () => {
    expect(qrScanner).toContain("useId()");
    expect(qrScanner).toContain("Html5QrcodeSupportedFormats.QR_CODE");
    expect(qrScanner).not.toContain("Html5QrcodeSupportedFormats.CODE_128");
    expect(qrScanner).toContain("continuous = false");
    expect(qrScanner).toContain("now - lastScan.current.at < 1600");
    expect(checkinComponent).toContain("continuous");
  });

  it("requires fresh five-per-team check-in counts before enabling kickoff", () => {
    expect(matchRoute).toContain("const refreshedRoster = await checkinRoster.refetch();");
    expect(matchRoute).toContain("teamACount < 5 || teamBCount < 5");
    expect(matchRoute).toContain("Kickoff diblokir");
  });
});

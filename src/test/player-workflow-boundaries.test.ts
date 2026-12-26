import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const migration = readFileSync(
  `${root}/supabase/migrations/20261226134212_player_workflow_access_and_screening.sql`,
  "utf8",
);
const registrationBoundaryMigration = readFileSync(
  `${root}/database/migrations/0061_player_registration_boundaries.sql`,
  "utf8",
);
const screeningRoute = readFileSync(`${root}/src/routes/events.$id.screening.tsx`, "utf8");
const scannerPanel = readFileSync(
  `${root}/src/components/player/TournamentPlayerScanPanel.tsx`,
  "utf8",
);
const playersHook = readFileSync(`${root}/src/hooks/usePlayers.ts`, "utf8");
const playerRegistrationForm = readFileSync(
  `${root}/src/components/player/PlayerRegistrationForm.tsx`,
  "utf8",
);
const playerDirectory = readFileSync(
  `${root}/src/components/player/KeabsahanVerificationTable.tsx`,
  "utf8",
);
const authContext = readFileSync(`${root}/src/contexts/AuthContext.tsx`, "utf8");
const tournamentMigration = readFileSync(
  `${root}/supabase/migrations/0056_tournament_confirmation_deposit_withdrawal.sql`,
  "utf8",
);
const organizationVerificationMigration = readFileSync(
  `${root}/supabase/migrations/0036_organization_verification_status.sql`,
  "utf8",
);

function functionSource(source: string, signature: string) {
  const start = source.indexOf(signature);
  if (start < 0) return "";
  const end = source.indexOf("\n$$;", start);
  return end < 0 ? "" : source.slice(start, end);
}

describe("player workflow access boundaries", () => {
  it("routes player registration through the manager-owned organization RPC only", () => {
    const registrationMutation = playersHook.slice(
      playersHook.indexOf("export function useRegisterPlayer()"),
      playersHook.indexOf("export function useReviewPlayer()"),
    );
    expect(registrationBoundaryMigration).toContain("register_player_for_organization_rpc");
    expect(registrationBoundaryMigration).toContain("Association administrators and panitia cannot register players");
    expect(registrationBoundaryMigration).toContain("REVOKE INSERT ON TABLE public.players FROM PUBLIC, anon, authenticated");
    expect(registrationBoundaryMigration).toContain("NEW.registered_school_id IS DISTINCT FROM OLD.registered_school_id");
    expect(registrationBoundaryMigration).toContain("NEW.registered_club_id IS DISTINCT FROM OLD.registered_club_id");
    expect(registrationBoundaryMigration).toContain("idx_players_nisn_unique_nonnull");
    expect(registrationMutation).toContain('"register_player_for_organization_rpc"');
    expect(registrationMutation).not.toMatch(/from\("players"\)\s*\.insert/);
    expect(playerRegistrationForm).toContain("registration_entity_id: registrationEntityId");
  });

  it("derives player region from the caller-managed organization", () => {
    expect(registrationBoundaryMigration).toContain("school_row.kabupaten_kota_id INTO v_region_id");
    expect(registrationBoundaryMigration).toContain("club_row.kabupaten_kota_id INTO v_region_id");
    expect(registrationBoundaryMigration).toContain("NEW.kabupaten_kota_id IS DISTINCT FROM v_region_id");
    expect(migration).toContain("Admin Kab/Kota may only access its own region");
  });

  it("keeps KIA as a valid alternative to a family card throughout verification", () => {
    expect(registrationBoundaryMigration).toContain("'kia'::public.player_document_type");
    expect(playerDirectory).toContain("familyIdentityValid");
    expect(playerDirectory).toContain('"kartu_keluarga", "kia"');
  });

  it("provides a detail action without exposing NIK in the admin table row", () => {
    expect(playerDirectory).toContain("Lihat detail");
    expect(playerDirectory).not.toContain("NIK {player.nik}");
    expect(playerDirectory).toContain("Detail dan verifikasi pemain");
  });

  it("allows active organization managers to submit players without granting approval", () => {
    const trigger = functionSource(
      migration,
      "CREATE OR REPLACE FUNCTION player_private.enforce_player_identity_rules()",
    );
    expect(trigger).toContain("public.has_role(actor_id, 'manajer_klub'::public.app_role)");
    expect(trigger).toContain("public.has_role(actor_id, 'official_sekolah'::public.app_role)");
    expect(trigger).toContain("manager_row.is_active");
    expect(trigger).toContain("NEW.verification_status <> 'pending'");
    expect(trigger).toContain("Only regional or provincial administrators may review players");
  });

  it("limits event barcode screening to a verified eligible player on that event roster", () => {
    const scannerRpc = functionSource(
      migration,
      "CREATE OR REPLACE FUNCTION public.screen_event_player_barcode_rpc(",
    );
    expect(scannerRpc).toContain("public.has_role(v_actor, 'panitia'::public.app_role)");
    expect(scannerRpc).toContain(
      "v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor",
    );
    expect(scannerRpc).toContain("team_row.event_id = p_event_id");
    expect(scannerRpc).toContain("team_row.roster_locked");
    expect(scannerRpc).toContain("roster_row.screening_status::text = 'ELIGIBLE'");
    expect(scannerRpc).toContain("player_row.verification_status::text = 'verified'");
    expect(scannerRpc).toContain("'player_name', v_player_name");
    expect(scannerRpc).not.toMatch(
      /'nik'|'nisn'|'student_id_number'|'document_number'|'file_url'|'date_of_birth'/i,
    );
  });

  it("keeps panitia out of document and full-roster screening access", () => {
    const documentGuard = functionSource(
      migration,
      "CREATE OR REPLACE FUNCTION public.can_review_tournament_player(",
    );
    const rosterDetailRpc = functionSource(
      migration,
      "CREATE OR REPLACE FUNCTION public.get_team_screening_details_rpc(",
    );
    expect(documentGuard).not.toContain("panitia");
    expect(rosterDetailRpc).not.toContain("panitia");
    const teamUpdateGuard = functionSource(
      migration,
      "CREATE OR REPLACE FUNCTION public.guard_event_team_association_screening()",
    );
    expect(teamUpdateGuard).toContain("public.is_admin_provinsi(v_actor)");
    expect(teamUpdateGuard).toContain(
      "public.has_role(v_actor, 'admin_kab_kota'::public.app_role)",
    );
    expect(teamUpdateGuard).toContain("v_is_manager_withdrawal");
    expect(teamUpdateGuard).not.toContain("panitia");
    expect(screeningRoute).toContain("useTournamentRosters(team.id, !isPanitia)");
    expect(screeningRoute).toContain("useTournamentOfficials(team.id, !isPanitia)");
    expect(screeningRoute).toContain("<TournamentPlayerScanPanel eventId={eventId} />");
    expect(screeningRoute).toContain('!isPanitia && <TabsContent value="roster"');
  });

  it("uses a scan-only UI and does not create match check-in records", () => {
    expect(scannerPanel).toContain("normalizePlayerCheckinCode(value)");
    expect(scannerPanel).toContain("useScreenEventPlayerBarcode(eventId)");
    expect(scannerPanel).toContain("Scan barcode pemain");
    expect(scannerPanel).not.toContain("useCheckInMatchPlayer");
    expect(scannerPanel).not.toContain("checked_in_at");
    expect(scannerPanel).not.toContain("<Input");
  });

  it("provides a scoped, paginated admin directory and isolates cached player data by user", () => {
    const directoryRpc = functionSource(
      migration,
      "CREATE OR REPLACE FUNCTION public.get_player_admin_directory_rpc(",
    );
    expect(directoryRpc).toContain("public.is_admin_provinsi(v_actor)");
    expect(directoryRpc).toContain("public.has_role(v_actor, 'admin_kab_kota'::public.app_role)");
    expect(directoryRpc).toContain("Admin Kab/Kota has no assigned region");
    expect(directoryRpc).toContain("LIMIT v_limit OFFSET v_offset");
    expect(directoryRpc).toContain("'total', v_total");
    expect(playerDirectory).toContain('<SelectItem value="all">Semua status</SelectItem>');
    expect(playerDirectory).toContain("usePlayerAdminDirectory({");
    expect(playerDirectory).toContain("Halaman berikutnya");
    expect(playersHook).toContain('queryKey: ["players", user?.id');
    expect(playersHook).toContain('queryKey: ["player-details", user?.id, playerId]');
    expect(authContext).toContain("queryClient.clear()");
  });

  it("retains the verified-player gate when tournament rosters are saved", () => {
    const candidatesRpc = functionSource(
      tournamentMigration,
      "CREATE OR REPLACE FUNCTION public.get_manager_team_roster_candidates_rpc(",
    );
    const saveRpc = functionSource(
      tournamentMigration,
      "CREATE OR REPLACE FUNCTION public.save_manager_tournament_roster_rpc(",
    );
    expect(candidatesRpc).toContain("player_row.verification_status = 'verified'");
    expect(saveRpc).toContain("NOT player_row.is_verified");
    expect(saveRpc).toContain("player_row.verification_status <> 'verified'");
  });

  it("keeps school and club verification restricted to AFP and same-region AFK", () => {
    const verificationRpc = functionSource(
      organizationVerificationMigration,
      "CREATE OR REPLACE FUNCTION public.set_entity_verification_status(",
    );
    expect(verificationRpc).toContain("public.is_admin_provinsi(caller)");
    expect(verificationRpc).toContain("public.has_role(caller, 'admin_kab_kota'::public.app_role)");
    expect(verificationRpc).toContain("public.is_same_region(entity_region, caller)");
    expect(verificationRpc).not.toContain("manajer_klub");
    expect(verificationRpc).not.toContain("official_sekolah");
  });
});

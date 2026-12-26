-- 0063: jadwal tanpa wasit dan skrining otomatis saat pendaftaran tim.
-- 1. Pertandingan terjadwal boleh belum memiliki wasit 1 dan 2; keduanya wajib sebelum laga dimulai/selesai.
-- 2. Skrining otomatis boleh mengubah status tim menjadi SCREENING_PASSED/NEEDS_REVISION saat pendaftaran.
--    Pengesahan, penolakan, dan penguncian roster tetap hanya oleh admin AFP/AFK.
-- Tidak mengubah data atau struktur tabel; aman dijalankan ulang.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.validate_match_official_assignments()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  official_id uuid;
BEGIN
  -- Berjalan setelah sync_digital_match_fields, sehingga status dan status_code sudah selaras.
  IF NEW.status IN ('in_progress', 'completed')
    OR NEW.status_code::text IN ('in_progress', 'completed') THEN
    IF NEW.referee_1_id IS NULL OR NEW.referee_2_id IS NULL THEN
      RAISE EXCEPTION 'LEAD_AND_SECOND_REFEREE_REQUIRED';
    END IF;
  ELSIF (NEW.referee_1_id IS NULL) <> (NEW.referee_2_id IS NULL) THEN
    RAISE EXCEPTION 'LEAD_AND_SECOND_REFEREE_REQUIRED';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.event_id IS NOT DISTINCT FROM OLD.event_id
      AND NEW.referee_1_id IS NOT DISTINCT FROM OLD.referee_1_id
      AND NEW.referee_2_id IS NOT DISTINCT FROM OLD.referee_2_id
      AND NEW.referee_3_id IS NOT DISTINCT FROM OLD.referee_3_id
      AND NEW.timekeeper_id IS NOT DISTINCT FROM OLD.timekeeper_id
      AND NEW.match_commissioner_id IS NOT DISTINCT FROM OLD.match_commissioner_id THEN
      RETURN NEW;
    END IF;
  END IF;

  FOREACH official_id IN ARRAY ARRAY[
    NEW.referee_1_id,
    NEW.referee_2_id,
    NEW.referee_3_id,
    NEW.timekeeper_id,
    NEW.match_commissioner_id
  ] LOOP
    IF official_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM public.event_assignments AS assignment
      WHERE assignment.event_id = NEW.event_id
        AND assignment.referee_id = official_id
        AND assignment.status = 'confirmed'
        AND assignment.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'MATCH_OFFICIAL_NOT_CONFIRMED_FOR_EVENT';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS validate_match_official_assignments_trigger ON public.event_matches;
CREATE TRIGGER validate_match_official_assignments_trigger
BEFORE INSERT OR UPDATE OF event_id, referee_1_id, referee_2_id, referee_3_id, timekeeper_id,
  match_commissioner_id, status, status_code
ON public.event_matches
FOR EACH ROW EXECUTE FUNCTION public.validate_match_official_assignments();

CREATE OR REPLACE FUNCTION public.guard_event_team_association_screening()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event_region uuid;
  v_is_association_admin boolean;
  v_is_manager_withdrawal boolean;
  v_is_auto_screening boolean;
  v_screening_changed boolean;
BEGIN
  v_screening_changed := NEW.status IS DISTINCT FROM OLD.status
    OR NEW.screening_notes IS DISTINCT FROM OLD.screening_notes
    OR NEW.screening_verified_at IS DISTINCT FROM OLD.screening_verified_at
    OR NEW.screening_verified_by IS DISTINCT FROM OLD.screening_verified_by
    OR NEW.roster_locked IS DISTINCT FROM OLD.roster_locked
    OR NEW.roster_locked_at IS DISTINCT FROM OLD.roster_locked_at
    OR NEW.roster_locked_by IS DISTINCT FROM OLD.roster_locked_by;
  IF NOT v_screening_changed THEN RETURN NEW; END IF;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT event_row.kabupaten_kota_id INTO v_event_region
  FROM public.events AS event_row
  WHERE event_row.id = OLD.event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;

  v_is_association_admin := public.is_admin_provinsi(v_actor)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_event_region, v_actor)
    );
  v_is_manager_withdrawal := OLD.registration_state = 'CONFIRMED'
    AND NEW.registration_state = 'WITHDRAWN'
    AND NEW.status::text = 'REJECTED'
    AND NEW.manager_user_id = v_actor
    AND NEW.withdrawn_by = v_actor
    AND NEW.withdrawn_at IS NOT NULL
    AND length(pg_catalog.btrim(coalesce(NEW.withdrawal_reason, ''))) > 0;
  -- Hanya hasil hitung validate_team_roster_screening untuk tim ini; bukan keputusan pengesahan.
  -- Setelah hasil skrining keluar, hanya manajer tim (atau AFP/AFK) yang dapat memicu skrining ulang.
  v_is_auto_screening := pg_catalog.current_setting('app.auto_screening_team', true) IS NOT DISTINCT FROM OLD.id::text
    AND NOT coalesce(OLD.roster_locked, false)
    AND NEW.roster_locked IS NOT DISTINCT FROM OLD.roster_locked
    AND NEW.roster_locked_at IS NOT DISTINCT FROM OLD.roster_locked_at
    AND NEW.roster_locked_by IS NOT DISTINCT FROM OLD.roster_locked_by
    AND NEW.screening_verified_at IS NOT DISTINCT FROM OLD.screening_verified_at
    AND NEW.screening_verified_by IS NOT DISTINCT FROM OLD.screening_verified_by
    AND NEW.status::text IN ('SCREENING_PASSED', 'NEEDS_REVISION')
    AND (
      OLD.status::text IN ('DRAFT', 'SUBMITTED')
      OR (OLD.status::text IN ('NEEDS_REVISION', 'SCREENING_PASSED') AND OLD.manager_user_id = v_actor)
    );

  IF NOT (
    coalesce(v_is_association_admin, false)
    OR coalesce(v_is_manager_withdrawal, false)
    OR coalesce(v_is_auto_screening, false)
  ) THEN
    RAISE EXCEPTION 'Only AFP/AFK may decide roster screening and freeze status';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_team_roster_screening(p_team_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  team_row public.event_teams%ROWTYPE;
  event_row public.events%ROWTYPE;
  category_row public.event_categories%ROWTYPE;
  roster_row public.event_team_rosters%ROWTYPE;
  player_row public.players%ROWTYPE;
  detail_item jsonb;
  details jsonb := '[]'::jsonb;
  eligible_count integer := 0;
  invalid_count integer := 0;
  total_players integer := 0;
  final_status public.event_team_status;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO team_row FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
  SELECT * INTO event_row FROM public.events WHERE id = team_row.event_id;
  SELECT * INTO category_row FROM public.event_categories WHERE id = team_row.category_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Category not found'; END IF;

  IF team_row.manager_user_id <> v_actor
    AND NOT public.is_admin_provinsi(v_actor)
    AND NOT (
      public.has_role(v_actor, 'panitia'::public.app_role)
      AND (event_row.created_by = v_actor OR event_row.organizer_user_id = v_actor)
    ) THEN
    RAISE EXCEPTION 'Not authorized to screen this team';
  END IF;

  FOR roster_row IN
    SELECT * FROM public.event_team_rosters WHERE team_id = p_team_id
  LOOP
    total_players := total_players + 1;
    SELECT * INTO player_row FROM public.players WHERE id = roster_row.player_id;

    roster_row.screening_status := 'ELIGIBLE';
    roster_row.screening_reason := NULL;

    IF player_row.verification_status = 'suspended'::public.player_verification_status THEN
      roster_row.screening_status := 'SUSPENDED';
      roster_row.screening_reason := 'Pemain sedang dikenakan sanksi disiplin.';
    ELSIF player_row.verification_status <> 'verified'::public.player_verification_status THEN
      roster_row.screening_status := 'DOCUMENT_UNVERIFIED';
      roster_row.screening_reason := 'Status identitas atau dokumen pemain belum VERIFIED.';
    ELSIF category_row.min_birth_date IS NOT NULL
      AND player_row.date_of_birth < category_row.min_birth_date THEN
      roster_row.screening_status := 'AGE_INVALID';
      roster_row.screening_reason := 'Pemain lahir melewati batas usia maksimum.';
    ELSIF category_row.max_birth_date IS NOT NULL
      AND player_row.date_of_birth > category_row.max_birth_date THEN
      roster_row.screening_status := 'AGE_INVALID';
      roster_row.screening_reason := 'Pemain lahir sebelum rentang usia minimum.';
    ELSIF EXISTS (
      SELECT 1
      FROM public.event_team_rosters AS other_roster
      JOIN public.event_teams AS other_team ON other_team.id = other_roster.team_id
      WHERE other_roster.player_id = roster_row.player_id
        AND other_team.event_id = team_row.event_id
        AND other_team.id <> team_row.id
        AND other_team.status <> 'REJECTED'::public.event_team_status
    ) THEN
      roster_row.screening_status := 'DUAL_REPRESENTATION';
      roster_row.screening_reason := 'Pemain sudah terdaftar di tim lain pada event yang sama.';
    ELSIF category_row.category_type IN (
      'SEKOLAH_SD'::public.tournament_category_type,
      'SEKOLAH_SMP'::public.tournament_category_type,
      'SEKOLAH_SMA'::public.tournament_category_type,
      'MAHASISWA'::public.tournament_category_type
    ) AND NOT EXISTS (
      SELECT 1 FROM public.player_academic_history AS history_row
      WHERE history_row.player_id = roster_row.player_id
        AND history_row.is_current
        AND history_row.status = 'aktif'
        AND history_row.school_id = team_row.school_id
    ) THEN
      roster_row.screening_status := 'AFFILIATION_INVALID';
      roster_row.screening_reason := 'Pemain tidak memiliki afiliasi aktif dengan sekolah tim.';
    ELSIF category_row.category_type IN (
      'AKADEMI_USIA_DINI'::public.tournament_category_type,
      'KLUB_UMUM'::public.tournament_category_type
    ) AND NOT EXISTS (
      SELECT 1 FROM public.player_club_affiliations AS affiliation_row
      WHERE affiliation_row.player_id = roster_row.player_id
        AND affiliation_row.club_id = team_row.club_id
        AND affiliation_row.is_active
    ) THEN
      roster_row.screening_status := 'AFFILIATION_INVALID';
      roster_row.screening_reason := 'Pemain tidak memiliki afiliasi aktif dengan klub tim.';
    END IF;

    IF roster_row.screening_status = 'ELIGIBLE' THEN eligible_count := eligible_count + 1;
    ELSE invalid_count := invalid_count + 1; END IF;

    UPDATE public.event_team_rosters
    SET screening_status = roster_row.screening_status,
        screening_reason = roster_row.screening_reason
    WHERE id = roster_row.id;

    detail_item := pg_catalog.jsonb_build_object(
      'player_id', roster_row.player_id,
      'status', roster_row.screening_status,
      'reason', roster_row.screening_reason
    );
    details := details || pg_catalog.jsonb_build_array(detail_item);
  END LOOP;

  IF invalid_count > 0 THEN
    final_status := 'NEEDS_REVISION'::public.event_team_status;
  ELSIF total_players < category_row.min_players OR total_players > category_row.max_players THEN
    final_status := 'NEEDS_REVISION'::public.event_team_status;
  ELSE
    final_status := 'SCREENING_PASSED'::public.event_team_status;
  END IF;

  -- Menandai pembaruan ini sebagai hasil hitung skrining otomatis bagi guard status tim.
  PERFORM pg_catalog.set_config('app.auto_screening_team', p_team_id::text, true);
  UPDATE public.event_teams
  SET status = final_status,
      screening_notes = CASE
        WHEN invalid_count > 0 THEN 'Ada pemain yang belum lolos seluruh parameter skrining.'
        WHEN total_players < category_row.min_players THEN pg_catalog.format('Kuota kurang dari minimum %s pemain.', category_row.min_players)
        WHEN total_players > category_row.max_players THEN pg_catalog.format('Kuota melebihi maksimum %s pemain.', category_row.max_players)
        ELSE 'Seluruh pemain lolos skrining otomatis.'
      END,
      submitted_at = CASE WHEN final_status = 'SCREENING_PASSED'::public.event_team_status THEN pg_catalog.now() ELSE submitted_at END,
      updated_at = pg_catalog.now()
  WHERE id = p_team_id;
  PERFORM pg_catalog.set_config('app.auto_screening_team', '', true);

  RETURN pg_catalog.jsonb_build_object(
    'total_players', total_players,
    'eligible_count', eligible_count,
    'invalid_count', invalid_count,
    'team_status', final_status,
    'details', details
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_match_official_assignments() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_event_team_association_screening() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_team_roster_screening(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_team_roster_screening(uuid) TO authenticated, service_role;

COMMIT;

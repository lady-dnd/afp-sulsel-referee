BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.match_player_checkins
  ADD COLUMN IF NOT EXISTS checkin_phase text NOT NULL DEFAULT 'PRE_MATCH',
  ADD COLUMN IF NOT EXISTS late_entry_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS late_entry_approved_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS late_entry_replaced_player_id uuid REFERENCES public.players(id) ON DELETE RESTRICT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.match_player_checkins'::regclass
      AND conname = 'match_player_checkins_checkin_phase_check'
  ) THEN
    ALTER TABLE public.match_player_checkins
      ADD CONSTRAINT match_player_checkins_checkin_phase_check
      CHECK (checkin_phase IN ('PRE_MATCH', 'LATE'));
  END IF;
END;
$$;

ALTER TABLE public.match_player_checkin_audit
  DROP CONSTRAINT IF EXISTS match_player_checkin_audit_action_check;
ALTER TABLE public.match_player_checkin_audit
  ADD CONSTRAINT match_player_checkin_audit_action_check
  CHECK (action IN ('CHECK_IN', 'UNDO', 'LATE_ENTRY_APPROVED'));

CREATE OR REPLACE FUNCTION public.enforce_match_checkin_minimum_before_kickoff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_home_count bigint;
  v_away_count bigint;
  v_home_goalkeeper_count bigint;
  v_away_goalkeeper_count bigint;
BEGIN
  IF NOT (NEW.status::text = 'in_progress' OR NEW.status_code::text = 'in_progress')
    OR (OLD.status::text = 'in_progress' AND OLD.status_code::text = 'in_progress') THEN
    RETURN NEW;
  END IF;

  IF NEW.home_team_id IS NULL OR NEW.away_team_id IS NULL THEN
    RAISE EXCEPTION 'CHECKIN_MINIMUM_NOT_MET: Kedua tim pertandingan belum ditetapkan';
  END IF;

  SELECT count(DISTINCT checkin_row.player_id),
    count(DISTINCT checkin_row.player_id) FILTER (
      WHERE lineup_row.position::text = 'GK' AND lineup_row.lineup_role::text = 'STARTER'
    )
  INTO v_home_count, v_home_goalkeeper_count
  FROM public.match_player_checkins AS checkin_row
  JOIN public.event_team_rosters AS roster_row
    ON roster_row.id = checkin_row.roster_id AND roster_row.team_id = NEW.home_team_id
  JOIN public.event_teams AS team_row
    ON team_row.id = roster_row.team_id AND team_row.status::text = 'OFFICIALLY_APPROVED'
    AND team_row.roster_locked
  JOIN public.players AS player_row
    ON player_row.id = checkin_row.player_id AND player_row.is_verified
    AND player_row.verification_status::text = 'verified'
  JOIN public.match_lineups AS lineup_row
    ON lineup_row.match_id = NEW.id AND lineup_row.team_id = team_row.id
    AND lineup_row.player_id = player_row.id AND lineup_row.roster_id = roster_row.id
  WHERE checkin_row.match_id = NEW.id
    AND checkin_row.undone_at IS NULL
    AND checkin_row.checkin_phase = 'PRE_MATCH'
    AND roster_row.screening_status::text = 'ELIGIBLE';

  SELECT count(DISTINCT checkin_row.player_id),
    count(DISTINCT checkin_row.player_id) FILTER (
      WHERE lineup_row.position::text = 'GK' AND lineup_row.lineup_role::text = 'STARTER'
    )
  INTO v_away_count, v_away_goalkeeper_count
  FROM public.match_player_checkins AS checkin_row
  JOIN public.event_team_rosters AS roster_row
    ON roster_row.id = checkin_row.roster_id AND roster_row.team_id = NEW.away_team_id
  JOIN public.event_teams AS team_row
    ON team_row.id = roster_row.team_id AND team_row.status::text = 'OFFICIALLY_APPROVED'
    AND team_row.roster_locked
  JOIN public.players AS player_row
    ON player_row.id = checkin_row.player_id AND player_row.is_verified
    AND player_row.verification_status::text = 'verified'
  JOIN public.match_lineups AS lineup_row
    ON lineup_row.match_id = NEW.id AND lineup_row.team_id = team_row.id
    AND lineup_row.player_id = player_row.id AND lineup_row.roster_id = roster_row.id
  WHERE checkin_row.match_id = NEW.id
    AND checkin_row.undone_at IS NULL
    AND checkin_row.checkin_phase = 'PRE_MATCH'
    AND roster_row.screening_status::text = 'ELIGIBLE';

  IF v_home_count < 5 OR v_away_count < 5 THEN
    RAISE EXCEPTION 'CHECKIN_MINIMUM_NOT_MET: Tim A %/5, Tim B %/5', v_home_count, v_away_count;
  END IF;
  IF v_home_goalkeeper_count < 1 OR v_away_goalkeeper_count < 1 THEN
    RAISE EXCEPTION 'CHECKIN_GOALKEEPER_NOT_MET: Pastikan satu kiper pertandingan per tim sudah check-in';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_match_checkin_minimum_before_kickoff() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_match_checkin_minimum_before_kickoff_trigger ON public.event_matches;
CREATE TRIGGER enforce_match_checkin_minimum_before_kickoff_trigger
BEFORE UPDATE OF status, status_code ON public.event_matches
FOR EACH ROW EXECUTE FUNCTION public.enforce_match_checkin_minimum_before_kickoff();

CREATE OR REPLACE FUNCTION public.prevent_match_lineup_and_checkin_changes_after_kickoff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match_id uuid;
  v_status text;
  v_status_code text;
  v_finalized_at timestamptz;
  v_referee_1_id uuid;
  v_region_id uuid;
  v_registered_position text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_match_id := OLD.match_id;
  ELSE
    v_match_id := NEW.match_id;
  END IF;

  SELECT match_row.status::text, match_row.status_code::text, match_row.finalized_at
  INTO v_status, v_status_code, v_finalized_at
  FROM public.event_matches AS match_row
  WHERE match_row.id = v_match_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;

  IF TG_TABLE_NAME = 'match_player_checkins' THEN
    IF v_status = 'scheduled' AND v_status_code = 'scheduled' THEN
      IF TG_OP <> 'DELETE' AND NEW.checkin_phase IS DISTINCT FROM 'PRE_MATCH' THEN
        RAISE EXCEPTION 'MATCH_CHECKIN_PHASE_INVALID: Check-in pra-laga harus memakai fase PRE_MATCH';
      END IF;
    ELSIF v_status = 'in_progress' AND v_status_code = 'in_progress'
      AND TG_OP = 'INSERT' AND NEW.checkin_phase = 'LATE'
      AND EXISTS (
        SELECT 1
        FROM public.match_lineups AS lineup_row
        JOIN public.event_team_rosters AS roster_row
          ON roster_row.id = lineup_row.roster_id
          AND roster_row.team_id = lineup_row.team_id
          AND roster_row.player_id = lineup_row.player_id
        WHERE lineup_row.match_id = NEW.match_id
          AND lineup_row.player_id = NEW.player_id
          AND lineup_row.roster_id = NEW.roster_id
      ) THEN
      RETURN NEW;
    ELSIF v_status = 'in_progress' AND v_status_code = 'in_progress'
      AND TG_OP = 'UPDATE'
      AND OLD.checkin_phase = 'LATE' AND NEW.checkin_phase = 'LATE'
      AND OLD.late_entry_approved_at IS NULL AND NEW.late_entry_approved_at IS NOT NULL
      AND OLD.undone_at IS NULL AND NEW.undone_at IS NULL
      AND NEW.late_entry_approved_by = v_actor
      AND OLD.late_entry_replaced_player_id IS NULL
      AND NEW.late_entry_replaced_player_id IS NOT NULL
      AND NEW.match_id IS NOT DISTINCT FROM OLD.match_id
      AND NEW.roster_id IS NOT DISTINCT FROM OLD.roster_id
      AND NEW.player_id IS NOT DISTINCT FROM OLD.player_id
      AND NEW.checked_in_by IS NOT DISTINCT FROM OLD.checked_in_by
      AND NEW.checked_in_at IS NOT DISTINCT FROM OLD.checked_in_at
      AND NEW.undone_at IS NOT DISTINCT FROM OLD.undone_at
      AND NEW.undone_by IS NOT DISTINCT FROM OLD.undone_by
      AND NEW.undo_reason IS NOT DISTINCT FROM OLD.undo_reason THEN
      RETURN NEW;
    ELSE
      RAISE EXCEPTION 'MATCH_CHECKIN_LOCKED: Hanya pemain DSP yang dapat dicatat terlambat selama pertandingan berlangsung';
    END IF;
  ELSIF v_status IN ('in_progress', 'completed')
    OR v_status_code IN ('in_progress', 'completed') OR v_finalized_at IS NOT NULL THEN
    RAISE EXCEPTION 'MATCH_LINEUP_LOCKED: DSP terkunci setelah kickoff';
  END IF;

  IF TG_TABLE_NAME = 'match_lineups' AND TG_OP <> 'DELETE' THEN
    IF NEW.position::text = 'GK' THEN
      SELECT roster_row.position::text
      INTO v_registered_position
      FROM public.event_team_rosters AS roster_row
      WHERE roster_row.id = NEW.roster_id AND roster_row.player_id = NEW.player_id;

      IF v_registered_position IS DISTINCT FROM 'GK' THEN
        SELECT match_row.referee_1_id, event_row.kabupaten_kota_id
        INTO v_referee_1_id, v_region_id
        FROM public.event_matches AS match_row
        JOIN public.events AS event_row ON event_row.id = match_row.event_id
        WHERE match_row.id = v_match_id;

        IF NOT (
          (v_actor IS NOT NULL AND public.has_role(v_actor, 'wasit'::public.app_role)
            AND v_actor = v_referee_1_id)
          OR coalesce(public.is_admin_provinsi(v_actor), false)
          OR coalesce((v_actor IS NOT NULL
            AND public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(v_actor, v_region_id)), false)
        ) THEN
          RAISE EXCEPTION 'MATCH_EMERGENCY_GK_REQUIRES_REFEREE_1: Penetapan kiper pengganti harus disimpan oleh Wasit 1 atau admin berwenang';
        END IF;
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_match_lineup_and_checkin_changes_after_kickoff() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS prevent_match_checkin_changes_after_kickoff_trigger ON public.match_player_checkins;
CREATE TRIGGER prevent_match_checkin_changes_after_kickoff_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.match_player_checkins
FOR EACH ROW EXECUTE FUNCTION public.prevent_match_lineup_and_checkin_changes_after_kickoff();
DROP TRIGGER IF EXISTS prevent_match_lineup_changes_after_kickoff_trigger ON public.match_lineups;
CREATE TRIGGER prevent_match_lineup_changes_after_kickoff_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.match_lineups
FOR EACH ROW EXECUTE FUNCTION public.prevent_match_lineup_and_checkin_changes_after_kickoff();

CREATE OR REPLACE FUNCTION public.check_in_match_player_rpc(p_match_id uuid, p_barcode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_row record;
  v_checkin public.match_player_checkins%ROWTYPE;
  v_eligibility jsonb;
  v_reason_code text;
  v_reason text;
  v_payload jsonb;
  v_checkin_phase text;
  v_already_checked_in boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF upper(btrim(coalesce(p_barcode, ''))) !~ '^AFP-PL-[0-9]{4}-[0-9]{5}$' THEN
    RETURN jsonb_build_object('verdict', 'INVALID', 'reason_code', 'INVALID_BARCODE',
      'reason', 'Kode ID Card pemain tidak valid');
  END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  IF NOT public.can_operate_match_checkin(v_actor, p_match_id) THEN
    RAISE EXCEPTION 'Anda tidak berwenang melakukan check-in pertandingan ini';
  END IF;
  IF v_match.status_code::text NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION 'Check-in hanya tersedia sebelum kickoff atau saat pertandingan berlangsung';
  END IF;
  v_checkin_phase := CASE WHEN v_match.status_code::text = 'in_progress' THEN 'LATE' ELSE 'PRE_MATCH' END;

  SELECT * INTO v_player FROM public.players WHERE barcode_value = upper(btrim(p_barcode));
  IF NOT FOUND THEN
    RETURN jsonb_build_object('verdict', 'INVALID', 'reason_code', 'PLAYER_NOT_FOUND',
      'reason', 'ID Card tidak terdaftar');
  END IF;

  SELECT roster_row.id AS roster_id, team_row.id AS team_id, team_row.team_name::text AS team_name,
    roster_row.jersey_number, roster_row.position::text AS position,
    roster_row.screening_status::text AS screening_status, lineup_row.lineup_role::text AS dsp_status
  INTO v_row
  FROM public.event_teams AS team_row
  JOIN public.event_team_rosters AS roster_row ON roster_row.team_id = team_row.id
  LEFT JOIN public.match_lineups AS lineup_row ON lineup_row.match_id = p_match_id
    AND lineup_row.team_id = team_row.id AND lineup_row.player_id = v_player.id
    AND lineup_row.roster_id = roster_row.id
  WHERE team_row.id IN (v_match.home_team_id, v_match.away_team_id)
    AND team_row.event_id = v_match.event_id AND roster_row.player_id = v_player.id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('verdict', 'INVALID', 'reason_code', 'WRONG_MATCH_TEAM',
      'reason', 'Pemain tidak terdaftar pada tim di pertandingan ini',
      'player_id', v_player.id, 'player_name', v_player.full_name,
      'player_id_number', v_player.player_id_number, 'barcode_value', v_player.barcode_value,
      'photo_url', CASE WHEN v_player.is_verified AND v_player.verification_status::text = 'verified'
        AND v_player.photo_url IS NOT NULL THEN '/api/public/players/' || v_player.barcode_value || '/photo' END,
      'team_id', NULL, 'team_side', NULL, 'team_name', NULL, 'jersey_number', NULL,
      'position', NULL, 'screening_status', NULL, 'dsp_status', NULL,
      'unpaid_fine_amount', 0, 'discipline_status', 'UNKNOWN', 'was_already_checked_in', false);
  END IF;

  v_eligibility := public.match_player_ineligibility_reason(p_match_id, v_player.id);
  IF v_row.dsp_status IS NULL THEN
    v_reason_code := 'NOT_IN_DSP';
    v_reason := 'Pemain tidak tercantum dalam DSP pertandingan ini';
  ELSE
    v_reason_code := v_eligibility->>'reason_code';
    v_reason := v_eligibility->>'reason';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.match_incidents AS incident_row
    WHERE incident_row.match_id = p_match_id AND incident_row.player_id = v_player.id
      AND incident_row.incident_type_code::text = 'red_card'
  ) THEN
    v_reason_code := 'SUSPENDED';
    v_reason := 'Pemain terkena kartu merah pada pertandingan ini';
  END IF;

  v_payload := jsonb_build_object('player_id', v_player.id, 'player_name', v_player.full_name,
    'player_id_number', v_player.player_id_number, 'barcode_value', v_player.barcode_value,
    'photo_url', CASE WHEN v_player.photo_url IS NOT NULL
      THEN '/api/public/players/' || v_player.barcode_value || '/photo' END,
    'team_id', v_row.team_id,
    'team_side', CASE WHEN v_row.team_id = v_match.home_team_id THEN 'team_a' ELSE 'team_b' END,
    'team_name', v_row.team_name, 'jersey_number', v_row.jersey_number, 'position', v_row.position,
    'screening_status', v_row.screening_status, 'dsp_status', v_row.dsp_status,
    'unpaid_fine_amount', coalesce((v_eligibility->>'unpaid_fine_amount')::numeric, 0),
    'discipline_status', v_eligibility->>'discipline_status');

  IF v_reason_code IS NOT NULL THEN
    RETURN v_payload || jsonb_build_object('verdict', 'INVALID', 'reason_code', v_reason_code,
      'reason', v_reason, 'was_already_checked_in', false);
  END IF;

  SELECT * INTO v_checkin FROM public.match_player_checkins
  WHERE match_id = p_match_id AND player_id = v_player.id FOR UPDATE;
  IF FOUND AND v_checkin.undone_at IS NULL THEN
    v_already_checked_in := true;
  ELSIF FOUND AND v_checkin.undone_at IS NOT NULL AND v_checkin_phase = 'LATE' THEN
    RETURN v_payload || jsonb_build_object('verdict', 'INVALID',
      'reason_code', 'CHECKIN_PREVIOUSLY_REVERSED',
      'reason', 'Check-in yang pernah dibatalkan tidak dapat dipulihkan setelah kickoff',
      'was_already_checked_in', false);
  ELSE
    INSERT INTO public.match_player_checkins (match_id, roster_id, player_id, checked_in_by,
      checked_in_at, undone_at, undone_by, undo_reason, checkin_phase,
      late_entry_approved_at, late_entry_approved_by)
    VALUES (p_match_id, v_row.roster_id, v_player.id, v_actor, now(), NULL, NULL, NULL,
      v_checkin_phase, NULL, NULL)
    ON CONFLICT (match_id, player_id) DO UPDATE
    SET roster_id = EXCLUDED.roster_id, checked_in_by = EXCLUDED.checked_in_by,
      checked_in_at = EXCLUDED.checked_in_at, undone_at = NULL, undone_by = NULL,
      undo_reason = NULL, checkin_phase = EXCLUDED.checkin_phase,
      late_entry_approved_at = NULL, late_entry_approved_by = NULL
    RETURNING * INTO v_checkin;
    INSERT INTO public.match_player_checkin_audit (match_id, player_id, action, performed_by, reason)
    VALUES (p_match_id, v_player.id, 'CHECK_IN', v_actor,
      CASE WHEN v_checkin_phase = 'LATE' THEN 'LATE_CHECK_IN' END);
  END IF;

  RETURN v_payload || jsonb_build_object(
    'verdict', CASE WHEN v_already_checked_in OR v_checkin.checkin_phase = 'LATE'
      THEN 'WARNING' ELSE 'VALID' END,
    'reason_code', CASE WHEN v_already_checked_in THEN 'ALREADY_CHECKED_IN'
      WHEN v_checkin.checkin_phase = 'LATE' THEN 'LATE_CHECK_IN' END,
    'reason', CASE WHEN v_already_checked_in THEN 'Pemain sudah check-in sebelumnya'
      WHEN v_checkin.checkin_phase = 'LATE'
        THEN 'Kedatangan terlambat tercatat; pemain menunggu pengesahan pergantian sebelum masuk lapangan' END,
    'checked_in_at', v_checkin.checked_in_at, 'checkin_phase', v_checkin.checkin_phase,
    'late_entry_approved_at', v_checkin.late_entry_approved_at,
    'late_entry_replaced_player_id', v_checkin.late_entry_replaced_player_id,
    'late_entry_replaced_player_name', (SELECT player_row.full_name
      FROM public.players AS player_row WHERE player_row.id = v_checkin.late_entry_replaced_player_id),
    'checked_in_by_name', (SELECT profile_row.full_name::text FROM public.profiles profile_row WHERE profile_row.id = v_checkin.checked_in_by),
    'was_already_checked_in', v_already_checked_in);
END;
$$;

REVOKE ALL ON FUNCTION public.check_in_match_player_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_in_match_player_rpc(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_late_match_player_entry_rpc(
  p_match_id uuid,
  p_player_id uuid,
  p_replaced_player_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_checkin public.match_player_checkins%ROWTYPE;
  v_eligibility jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  IF v_match.status_code::text <> 'in_progress' OR v_match.finalized_at IS NOT NULL THEN
    RAISE EXCEPTION 'LATE_ENTRY_MATCH_NOT_ACTIVE: Pengesahan hanya tersedia saat pertandingan berlangsung';
  END IF;
  IF NOT public.can_operate_match_checkin(v_actor, p_match_id) OR NOT coalesce((
    public.is_admin_provinsi(v_actor)
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, (SELECT event_row.kabupaten_kota_id
        FROM public.events AS event_row WHERE event_row.id = v_match.event_id)))
    OR (public.has_role(v_actor, 'wasit'::public.app_role)
      AND v_actor IN (v_match.referee_1_id, v_match.referee_2_id, v_match.referee_3_id, v_match.timekeeper_id))
    OR v_match.match_commissioner_id = v_actor
  ), false) THEN
    RAISE EXCEPTION 'Anda tidak berwenang mengesahkan pergantian pemain terlambat';
  END IF;

  SELECT * INTO v_checkin FROM public.match_player_checkins
  WHERE match_id = p_match_id AND player_id = p_player_id FOR UPDATE;
  IF NOT FOUND OR v_checkin.undone_at IS NOT NULL OR v_checkin.checkin_phase <> 'LATE' THEN
    RAISE EXCEPTION 'LATE_ENTRY_CHECKIN_REQUIRED: Check-in terlambat aktif tidak ditemukan';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.match_lineups AS lineup_row
    WHERE lineup_row.match_id = p_match_id AND lineup_row.player_id = p_player_id
      AND lineup_row.roster_id = v_checkin.roster_id
  ) THEN
    RAISE EXCEPTION 'NOT_IN_DSP: Pemain tidak tercantum dalam DSP pertandingan ini';
  END IF;
  v_eligibility := public.match_player_ineligibility_reason(p_match_id, p_player_id);
  IF v_eligibility->>'reason' IS NOT NULL THEN
    RAISE EXCEPTION 'LATE_ENTRY_INELIGIBLE: %', v_eligibility->>'reason';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.match_incidents AS incident_row
    WHERE incident_row.match_id = p_match_id AND incident_row.player_id = p_player_id
      AND incident_row.incident_type_code::text = 'red_card'
  ) THEN
    RAISE EXCEPTION 'SUSPENDED: Pemain terkena kartu merah pada pertandingan ini';
  END IF;
  IF v_checkin.late_entry_approved_at IS NOT NULL THEN
    IF v_checkin.late_entry_replaced_player_id IS DISTINCT FROM p_replaced_player_id THEN
      RAISE EXCEPTION 'LATE_ENTRY_ALREADY_APPROVED: Pergantian pemain ini sudah tercatat';
    END IF;
    RETURN jsonb_build_object('approved', true, 'already_approved', true,
      'approved_at', v_checkin.late_entry_approved_at,
      'replaced_player_id', v_checkin.late_entry_replaced_player_id,
      'replaced_player_name', (SELECT player_row.full_name FROM public.players player_row
        WHERE player_row.id = v_checkin.late_entry_replaced_player_id));
  END IF;

  IF p_replaced_player_id IS NULL OR p_replaced_player_id = p_player_id OR NOT EXISTS (
    SELECT 1
    FROM public.match_lineups AS incoming_lineup
    JOIN public.match_lineups AS outgoing_lineup
      ON outgoing_lineup.match_id = incoming_lineup.match_id
      AND outgoing_lineup.team_id = incoming_lineup.team_id
    JOIN public.match_player_checkins AS outgoing_checkin
      ON outgoing_checkin.match_id = outgoing_lineup.match_id
      AND outgoing_checkin.roster_id = outgoing_lineup.roster_id
      AND outgoing_checkin.player_id = outgoing_lineup.player_id
      AND outgoing_checkin.undone_at IS NULL
      AND (outgoing_checkin.checkin_phase = 'PRE_MATCH'
        OR (outgoing_checkin.checkin_phase = 'LATE'
          AND outgoing_checkin.late_entry_approved_at IS NOT NULL))
    WHERE incoming_lineup.match_id = p_match_id
      AND incoming_lineup.player_id = p_player_id
      AND incoming_lineup.roster_id = v_checkin.roster_id
      AND outgoing_lineup.player_id = p_replaced_player_id
      AND NOT EXISTS (
        SELECT 1 FROM public.match_player_checkins AS prior_substitution
        WHERE prior_substitution.match_id = p_match_id
          AND prior_substitution.late_entry_replaced_player_id = outgoing_lineup.player_id
          AND prior_substitution.undone_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.match_incidents AS red_card
        WHERE red_card.match_id = p_match_id
          AND red_card.player_id = outgoing_lineup.player_id
          AND red_card.incident_type_code::text = 'red_card'
      )
  ) THEN
    RAISE EXCEPTION 'LATE_ENTRY_REPLACEMENT_REQUIRED: Pilih pemain DSP satu tim yang sudah check-in dan belum terkena kartu merah';
  END IF;

  UPDATE public.match_player_checkins
  SET late_entry_approved_at = now(), late_entry_approved_by = v_actor,
    late_entry_replaced_player_id = p_replaced_player_id
  WHERE id = v_checkin.id
  RETURNING * INTO v_checkin;
  INSERT INTO public.match_player_checkin_audit (match_id, player_id, action, performed_by, reason)
  VALUES (p_match_id, p_player_id, 'LATE_ENTRY_APPROVED', v_actor,
    format('Pemain %s masuk menggantikan %s', p_player_id, p_replaced_player_id));

  RETURN jsonb_build_object('approved', true, 'already_approved', false,
    'approved_at', v_checkin.late_entry_approved_at, 'approved_by', v_actor,
    'replaced_player_id', p_replaced_player_id,
    'replaced_player_name', (SELECT player_row.full_name FROM public.players player_row
      WHERE player_row.id = p_replaced_player_id));
END;
$$;

REVOKE ALL ON FUNCTION public.approve_late_match_player_entry_rpc(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_late_match_player_entry_rpc(uuid, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_match_player_checkin_roster_details_rpc(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_rows jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.can_operate_match_checkin(v_actor, p_match_id) THEN
    RAISE EXCEPTION 'Anda tidak berwenang melihat check-in pertandingan ini';
  END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;

  SELECT coalesce(jsonb_agg(row_data ORDER BY side_order, jersey_number, player_name), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT CASE WHEN team_row.id = v_match.home_team_id THEN 0 ELSE 1 END AS side_order,
      roster_row.jersey_number, player_row.full_name::text AS player_name,
      jsonb_build_object('roster_id', roster_row.id, 'team_id', team_row.id,
        'team_side', CASE WHEN team_row.id = v_match.home_team_id THEN 'team_a' ELSE 'team_b' END,
        'team_name', team_row.team_name, 'player_id', player_row.id,
        'player_name', player_row.full_name, 'player_id_number', player_row.player_id_number,
        'barcode_value', player_row.barcode_value,
        'photo_url', CASE WHEN player_row.photo_url IS NOT NULL
          THEN '/api/public/players/' || player_row.barcode_value || '/photo' END,
        'jersey_number', roster_row.jersey_number, 'position', roster_row.position,
        'screening_status', roster_row.screening_status, 'dsp_status', lineup_row.lineup_role,
        'dsp_submitted', EXISTS (SELECT 1 FROM public.match_lineups team_lineup
          WHERE team_lineup.match_id = p_match_id AND team_lineup.team_id = team_row.id),
        'unpaid_fine_amount', coalesce(fines.unpaid_amount, 0),
        'discipline_status', discipline.reason->>'discipline_status',
        'checked_in_at', CASE WHEN checkin_row.undone_at IS NULL THEN checkin_row.checked_in_at END,
        'checkin_phase', CASE WHEN checkin_row.undone_at IS NULL THEN checkin_row.checkin_phase END,
        'late_entry_approved_at', CASE WHEN checkin_row.undone_at IS NULL THEN checkin_row.late_entry_approved_at END,
        'late_entry_approved_by_name', CASE WHEN checkin_row.undone_at IS NULL THEN late_approver.full_name END,
        'late_entry_replaced_player_id', CASE WHEN checkin_row.undone_at IS NULL THEN checkin_row.late_entry_replaced_player_id END,
        'late_entry_replaced_player_name', CASE WHEN checkin_row.undone_at IS NULL THEN replaced_player.full_name END,
        'checked_in_by_name', CASE WHEN checkin_row.undone_at IS NULL THEN checker.full_name END) AS row_data
    FROM public.event_teams team_row
    JOIN public.event_team_rosters roster_row ON roster_row.team_id = team_row.id
    JOIN public.players player_row ON player_row.id = roster_row.player_id
    LEFT JOIN public.match_lineups lineup_row ON lineup_row.match_id = p_match_id
      AND lineup_row.team_id = team_row.id AND lineup_row.player_id = player_row.id
      AND lineup_row.roster_id = roster_row.id
    LEFT JOIN public.match_player_checkins checkin_row ON checkin_row.match_id = p_match_id
      AND checkin_row.roster_id = roster_row.id
    LEFT JOIN public.profiles checker ON checker.id = checkin_row.checked_in_by AND checkin_row.undone_at IS NULL
    LEFT JOIN public.profiles late_approver ON late_approver.id = checkin_row.late_entry_approved_by
      AND checkin_row.undone_at IS NULL
    LEFT JOIN public.players replaced_player ON replaced_player.id = checkin_row.late_entry_replaced_player_id
      AND checkin_row.undone_at IS NULL
    LEFT JOIN LATERAL (
      SELECT coalesce(sum(fine_row.fine_amount), 0) AS unpaid_amount
      FROM public.match_card_fines fine_row
      WHERE fine_row.event_id = v_match.event_id AND fine_row.match_id <> p_match_id
        AND fine_row.player_id = player_row.id AND fine_row.payment_status::text = 'UNPAID'
    ) fines ON true
    LEFT JOIN LATERAL (SELECT public.match_player_ineligibility_reason(p_match_id, player_row.id) AS reason) discipline ON true
    WHERE team_row.id IN (v_match.home_team_id, v_match.away_team_id)
      AND team_row.event_id = v_match.event_id AND team_row.status::text = 'OFFICIALLY_APPROVED'
      AND team_row.roster_locked AND roster_row.screening_status::text = 'ELIGIBLE'
      AND player_row.is_verified AND player_row.verification_status::text = 'verified'
  ) eligible_rows;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.get_match_player_checkin_roster_details_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_match_player_checkin_roster_details_rpc(uuid) TO authenticated;

COMMIT;
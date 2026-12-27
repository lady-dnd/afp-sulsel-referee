-- DRAFT OFFLINE: approval and isolated staging verification required before use.
-- Depends on 0026, 0041, 0053, 0063, and 0064 contracts.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.match_incidents') IS NULL
    OR to_regclass('public.match_card_fines') IS NULL
    OR to_regclass('public.match_player_checkins') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: match, player, DSP, discipline, or check-in tables are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: AFP authorization helpers are missing';
  END IF;

  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (table_name, column_name) IN (
        ('events', 'created_by'), ('events', 'organizer_user_id'),
        ('event_matches', 'home_team_id'), ('event_matches', 'away_team_id'),
        ('event_matches', 'status'), ('event_matches', 'status_code'),
        ('event_matches', 'match_commissioner_id'), ('event_teams', 'status'),
        ('event_teams', 'roster_locked'), ('event_team_rosters', 'screening_status'),
        ('event_team_rosters', 'position'), ('players', 'barcode_value'),
        ('players', 'photo_url'), ('players', 'is_verified'),
        ('players', 'verification_status'), ('match_lineups', 'lineup_role'),
        ('match_card_fines', 'payment_status'), ('match_incidents', 'incident_type_code')
      )
  ) <> 18 THEN
    RAISE EXCEPTION 'Preflight failed: check-in eligibility columns differ from expected contracts';
  END IF;
END;
$preflight$;

ALTER TABLE public.match_player_checkins
  ADD COLUMN IF NOT EXISTS undone_at timestamptz,
  ADD COLUMN IF NOT EXISTS undone_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS undo_reason text;

CREATE TABLE IF NOT EXISTS public.match_player_checkin_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.event_matches(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('CHECK_IN', 'UNDO')),
  performed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  performed_at timestamptz NOT NULL DEFAULT now(),
  reason text
);

CREATE INDEX IF NOT EXISTS idx_match_player_checkin_audit_match_time
  ON public.match_player_checkin_audit (match_id, performed_at DESC);

ALTER TABLE public.match_player_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_player_checkin_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.match_player_checkins, public.match_player_checkin_audit
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_operate_match_checkin(p_actor uuid, p_match_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_actor IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.event_matches AS match_row
    JOIN public.events AS event_row ON event_row.id = match_row.event_id
    WHERE match_row.id = p_match_id
      AND (
        public.is_admin_provinsi(p_actor)
        OR (
          public.has_role(p_actor, 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(p_actor, event_row.kabupaten_kota_id)
        )
        OR (
          public.has_role(p_actor, 'wasit'::public.app_role)
          AND p_actor IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
        OR match_row.match_commissioner_id = p_actor
        OR (
          public.has_role(p_actor, 'panitia'::public.app_role)
          AND p_actor IN (event_row.created_by, event_row.organizer_user_id)
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_operate_match_checkin(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_match_player_checkin_roster_rpc(p_match_id uuid)
RETURNS TABLE (
  roster_id uuid,
  team_id uuid,
  team_name text,
  player_id uuid,
  player_name text,
  player_id_number text,
  jersey_number integer,
  checked_in_at timestamptz,
  checked_in_by_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.can_operate_match_checkin(v_actor, p_match_id) THEN
    RAISE EXCEPTION 'Anda tidak berwenang melihat check-in pertandingan ini';
  END IF;

  RETURN QUERY
  SELECT
    roster_row.id,
    team_row.id,
    team_row.team_name::text,
    player_row.id,
    player_row.full_name::text,
    player_row.player_id_number::text,
    roster_row.jersey_number,
    CASE WHEN checkin_row.undone_at IS NULL THEN checkin_row.checked_in_at END,
    CASE WHEN checkin_row.undone_at IS NULL THEN checker.full_name::text END
  FROM public.event_matches AS match_row
  JOIN public.event_teams AS team_row
    ON team_row.id IN (match_row.home_team_id, match_row.away_team_id)
    AND team_row.event_id = match_row.event_id
  JOIN public.event_team_rosters AS roster_row ON roster_row.team_id = team_row.id
  JOIN public.players AS player_row ON player_row.id = roster_row.player_id
  LEFT JOIN public.match_player_checkins AS checkin_row
    ON checkin_row.match_id = match_row.id AND checkin_row.roster_id = roster_row.id
  LEFT JOIN public.profiles AS checker
    ON checker.id = checkin_row.checked_in_by AND checkin_row.undone_at IS NULL
  WHERE match_row.id = p_match_id
    AND team_row.status::text = 'OFFICIALLY_APPROVED'
    AND team_row.roster_locked
    AND roster_row.screening_status::text = 'ELIGIBLE'
    AND player_row.is_verified
    AND player_row.verification_status::text = 'verified'
  ORDER BY
    CASE WHEN team_row.id = match_row.home_team_id THEN 0 ELSE 1 END,
    roster_row.jersey_number,
    player_row.full_name;
END;
$$;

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
    SELECT
      CASE WHEN team_row.id = v_match.home_team_id THEN 0 ELSE 1 END AS side_order,
      roster_row.jersey_number,
      player_row.full_name::text AS player_name,
      jsonb_build_object(
        'roster_id', roster_row.id,
        'team_id', team_row.id,
        'team_side', CASE WHEN team_row.id = v_match.home_team_id THEN 'team_a' ELSE 'team_b' END,
        'team_name', team_row.team_name,
        'player_id', player_row.id,
        'player_name', player_row.full_name,
        'player_id_number', player_row.player_id_number,
        'barcode_value', player_row.barcode_value,
        'photo_url', CASE WHEN player_row.photo_url IS NOT NULL
          THEN '/api/public/players/' || player_row.barcode_value || '/photo' END,
        'jersey_number', roster_row.jersey_number,
        'position', roster_row.position,
        'screening_status', roster_row.screening_status,
        'dsp_status', lineup_row.lineup_role,
        'unpaid_fine_amount', coalesce(fines.unpaid_amount, 0),
        'discipline_status', CASE
          WHEN discipline.has_red_card THEN 'SUSPENDED_RED_CARD'
          WHEN discipline.yellow_cards >= 2 THEN 'SUSPENDED_YELLOW_ACCUMULATION'
          ELSE 'CLEAR'
        END,
        'checked_in_at', CASE WHEN checkin_row.undone_at IS NULL THEN checkin_row.checked_in_at END,
        'checked_in_by_name', CASE WHEN checkin_row.undone_at IS NULL THEN checker.full_name END
      ) AS row_data
    FROM public.event_teams AS team_row
    JOIN public.event_team_rosters AS roster_row ON roster_row.team_id = team_row.id
    JOIN public.players AS player_row ON player_row.id = roster_row.player_id
    LEFT JOIN public.match_lineups AS lineup_row
      ON lineup_row.match_id = p_match_id
      AND lineup_row.team_id = team_row.id
      AND lineup_row.player_id = player_row.id
      AND lineup_row.roster_id = roster_row.id
    LEFT JOIN public.match_player_checkins AS checkin_row
      ON checkin_row.match_id = p_match_id AND checkin_row.roster_id = roster_row.id
    LEFT JOIN public.profiles AS checker
      ON checker.id = checkin_row.checked_in_by AND checkin_row.undone_at IS NULL
    LEFT JOIN LATERAL (
      SELECT coalesce(sum(fine_row.fine_amount), 0) AS unpaid_amount
      FROM public.match_card_fines AS fine_row
      WHERE fine_row.event_id = v_match.event_id
        AND fine_row.match_id <> p_match_id
        AND fine_row.player_id = player_row.id
        AND fine_row.payment_status::text = 'UNPAID'
    ) AS fines ON true
    LEFT JOIN LATERAL (
      SELECT
        count(*) FILTER (WHERE incident.incident_type_code::text = 'yellow_card')::integer AS yellow_cards,
        coalesce(bool_or(
          incident.incident_type_code::text = 'red_card'
          AND prior_match.match_date <= v_match.match_date
        ), false) AS has_red_card
      FROM public.match_incidents AS incident
      JOIN public.event_matches AS prior_match ON prior_match.id = incident.match_id
      WHERE prior_match.event_id = v_match.event_id
        AND prior_match.id <> p_match_id
        AND prior_match.status_code::text = 'completed'
        AND incident.player_id = player_row.id
        AND incident.incident_type_code::text IN ('yellow_card', 'red_card')
    ) AS discipline ON true
    WHERE team_row.id IN (v_match.home_team_id, v_match.away_team_id)
      AND team_row.event_id = v_match.event_id
      AND team_row.status::text = 'OFFICIALLY_APPROVED'
      AND team_row.roster_locked
      AND roster_row.screening_status::text = 'ELIGIBLE'
      AND player_row.is_verified
      AND player_row.verification_status::text = 'verified'
  ) AS eligible_rows;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_in_match_player_rpc(p_match_id uuid, p_barcode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_player record;
  v_row record;
  v_checkin public.match_player_checkins%ROWTYPE;
  v_fine_amount numeric(12, 2) := 0;
  v_unpaid_fine_count integer := 0;
  v_red_card boolean := false;
  v_yellow_count integer := 0;
  v_already_checked_in boolean := false;
  v_reason_code text;
  v_reason text;
  v_payload jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF upper(btrim(coalesce(p_barcode, ''))) !~ '^AFP-PL-[0-9]{4}-[0-9]{5}$' THEN
    RETURN jsonb_build_object(
      'verdict', 'INVALID', 'reason_code', 'INVALID_BARCODE',
      'reason', 'Kode ID Card pemain tidak valid'
    );
  END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  IF NOT public.can_operate_match_checkin(v_actor, p_match_id) THEN
    RAISE EXCEPTION 'Anda tidak berwenang melakukan check-in pertandingan ini';
  END IF;
  IF v_match.status_code::text NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION 'Check-in hanya tersedia saat pertandingan terjadwal atau berlangsung';
  END IF;

  SELECT player_row.* INTO v_player
  FROM public.players AS player_row
  WHERE player_row.barcode_value = upper(btrim(p_barcode));
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'verdict', 'INVALID', 'reason_code', 'PLAYER_NOT_FOUND',
      'reason', 'ID Card tidak terdaftar'
    );
  END IF;

  SELECT
    roster_row.id AS roster_id,
    team_row.id AS team_id,
    team_row.team_name::text AS team_name,
    team_row.status::text AS team_status,
    team_row.roster_locked,
    roster_row.screening_status::text AS screening_status,
    roster_row.jersey_number,
    roster_row.position::text AS position,
    lineup_row.lineup_role::text AS dsp_status
  INTO v_row
  FROM public.event_teams AS team_row
  JOIN public.event_team_rosters AS roster_row ON roster_row.team_id = team_row.id
  LEFT JOIN public.match_lineups AS lineup_row
    ON lineup_row.match_id = p_match_id
    AND lineup_row.team_id = team_row.id
    AND lineup_row.player_id = v_player.id
    AND lineup_row.roster_id = roster_row.id
  WHERE team_row.id IN (v_match.home_team_id, v_match.away_team_id)
    AND team_row.event_id = v_match.event_id
    AND roster_row.player_id = v_player.id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'verdict', 'INVALID', 'reason_code', 'WRONG_MATCH_TEAM',
      'reason', 'Pemain tidak terdaftar pada tim di pertandingan ini',
      'player_id', v_player.id,
      'player_name', v_player.full_name,
      'player_id_number', v_player.player_id_number,
      'barcode_value', v_player.barcode_value,
      'photo_url', CASE WHEN v_player.is_verified AND v_player.verification_status::text = 'verified'
        AND v_player.photo_url IS NOT NULL
        THEN '/api/public/players/' || v_player.barcode_value || '/photo' END,
      'team_id', NULL,
      'team_side', NULL,
      'team_name', NULL,
      'jersey_number', NULL,
      'position', NULL,
      'screening_status', NULL,
      'dsp_status', NULL,
      'unpaid_fine_amount', 0,
      'discipline_status', 'UNKNOWN',
      'was_already_checked_in', false
    );
  END IF;

  IF NOT v_player.is_verified OR v_player.verification_status::text <> 'verified' THEN
    v_reason_code := 'PLAYER_UNVERIFIED';
    v_reason := 'Identitas pemain belum terverifikasi';
  ELSIF v_row.team_status <> 'OFFICIALLY_APPROVED' THEN
    v_reason_code := 'TEAM_NOT_APPROVED';
    v_reason := 'Tim belum disahkan untuk bertanding';
  ELSIF NOT v_row.roster_locked THEN
    v_reason_code := 'ROSTER_NOT_LOCKED';
    v_reason := 'Roster tim belum dikunci';
  ELSIF v_row.screening_status = 'SUSPENDED' THEN
    v_reason_code := 'SUSPENDED';
    v_reason := 'Pemain berstatus terkena sanksi';
  ELSIF v_row.screening_status <> 'ELIGIBLE' THEN
    v_reason_code := 'SCREENING_FAILED';
    v_reason := 'Pemain tidak lolos screening roster';
  ELSIF v_row.dsp_status IS NULL THEN
    v_reason_code := 'NOT_IN_DSP';
    v_reason := 'Pemain tidak tercantum dalam DSP pertandingan ini';
  END IF;

  IF v_reason_code IS NULL THEN
    SELECT count(*)::integer, coalesce(sum(fine_row.fine_amount), 0)
    INTO v_unpaid_fine_count, v_fine_amount
    FROM public.match_card_fines AS fine_row
    WHERE fine_row.event_id = v_match.event_id
      AND fine_row.player_id = v_player.id
      AND fine_row.match_id <> p_match_id
      AND fine_row.payment_status::text = 'UNPAID';

    IF v_unpaid_fine_count > 0 THEN
      v_reason_code := 'UNPAID_FINE';
      v_reason := 'Pemain memiliki denda kartu yang belum lunas';
    END IF;
  END IF;

  IF v_reason_code IS NULL THEN
    SELECT coalesce(bool_or(incident.incident_type_code::text = 'red_card'), false)
    INTO v_red_card
    FROM public.match_incidents AS incident
    JOIN public.event_matches AS prior_match ON prior_match.id = incident.match_id
    WHERE prior_match.event_id = v_match.event_id
      AND prior_match.id <> p_match_id
      AND prior_match.status_code::text = 'completed'
      AND prior_match.match_date <= v_match.match_date
      AND incident.player_id = v_player.id
      AND incident.incident_type_code::text = 'red_card';

    SELECT count(*)::integer
    INTO v_yellow_count
    FROM public.match_incidents AS incident
    JOIN public.event_matches AS prior_match ON prior_match.id = incident.match_id
    WHERE prior_match.event_id = v_match.event_id
      AND prior_match.id <> p_match_id
      AND prior_match.status_code::text = 'completed'
      AND incident.player_id = v_player.id
      AND incident.incident_type_code::text = 'yellow_card';

    IF v_red_card OR v_yellow_count >= 2 THEN
      v_reason_code := 'SUSPENDED';
      v_reason := CASE WHEN v_red_card
        THEN 'Pemain terkena sanksi kartu merah'
        ELSE 'Pemain terkena sanksi akumulasi kartu kuning'
      END;
    END IF;
  END IF;

  v_payload := jsonb_build_object(
    'player_id', v_player.id,
    'player_name', v_player.full_name,
    'player_id_number', v_player.player_id_number,
    'barcode_value', v_player.barcode_value,
    'photo_url', CASE WHEN v_player.photo_url IS NOT NULL
      THEN '/api/public/players/' || v_player.barcode_value || '/photo' END,
    'team_id', v_row.team_id,
    'team_side', CASE WHEN v_row.team_id = v_match.home_team_id THEN 'team_a' ELSE 'team_b' END,
    'team_name', v_row.team_name,
    'jersey_number', v_row.jersey_number,
    'position', v_row.position,
    'screening_status', v_row.screening_status,
    'dsp_status', v_row.dsp_status,
    'unpaid_fine_amount', v_fine_amount,
    'discipline_status', CASE
      WHEN v_red_card THEN 'SUSPENDED_RED_CARD'
      WHEN v_yellow_count >= 2 THEN 'SUSPENDED_YELLOW_ACCUMULATION'
      WHEN v_row.screening_status = 'SUSPENDED' THEN 'SUSPENDED_ROSTER'
      ELSE 'CLEAR'
    END
  );

  IF v_reason_code IS NOT NULL THEN
    RETURN v_payload || jsonb_build_object(
      'verdict', 'INVALID', 'reason_code', v_reason_code, 'reason', v_reason,
      'was_already_checked_in', false
    );
  END IF;

  SELECT * INTO v_checkin
  FROM public.match_player_checkins
  WHERE match_id = p_match_id AND player_id = v_player.id
  FOR UPDATE;

  IF FOUND AND v_checkin.undone_at IS NULL THEN
    v_already_checked_in := true;
  ELSE
    INSERT INTO public.match_player_checkins (
      match_id, roster_id, player_id, checked_in_by, checked_in_at,
      undone_at, undone_by, undo_reason
    ) VALUES (
      p_match_id, v_row.roster_id, v_player.id, v_actor, now(), NULL, NULL, NULL
    )
    ON CONFLICT (match_id, player_id) DO UPDATE
    SET roster_id = EXCLUDED.roster_id,
        checked_in_by = EXCLUDED.checked_in_by,
        checked_in_at = EXCLUDED.checked_in_at,
        undone_at = NULL,
        undone_by = NULL,
        undo_reason = NULL
    RETURNING * INTO v_checkin;

    INSERT INTO public.match_player_checkin_audit (match_id, player_id, action, performed_by)
    VALUES (p_match_id, v_player.id, 'CHECK_IN', v_actor);
  END IF;

  v_payload := v_payload || jsonb_build_object(
    'verdict', CASE WHEN v_already_checked_in THEN 'WARNING' ELSE 'VALID' END,
    'reason_code', CASE WHEN v_already_checked_in THEN 'ALREADY_CHECKED_IN' END,
    'reason', CASE WHEN v_already_checked_in THEN 'Pemain sudah check-in sebelumnya' END,
    'checked_in_at', v_checkin.checked_in_at,
    'checked_in_by_name', (
      SELECT profile_row.full_name::text
      FROM public.profiles AS profile_row WHERE profile_row.id = v_checkin.checked_in_by
    ),
    'was_already_checked_in', v_already_checked_in
  );
  RETURN v_payload;
END;
$$;

CREATE OR REPLACE FUNCTION public.undo_match_player_checkin_rpc(
  p_match_id uuid,
  p_player_id uuid,
  p_reason text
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
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF length(btrim(coalesce(p_reason, ''))) < 3 OR length(btrim(p_reason)) > 500 THEN
    RAISE EXCEPTION 'Alasan pembatalan wajib diisi (3-500 karakter)';
  END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  IF NOT public.can_operate_match_checkin(v_actor, p_match_id) THEN
    RAISE EXCEPTION 'Anda tidak berwenang membatalkan check-in pertandingan ini';
  END IF;
  IF v_match.status_code::text NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION 'Check-in pertandingan yang sudah selesai tidak dapat dibatalkan';
  END IF;

  UPDATE public.match_player_checkins
  SET undone_at = now(), undone_by = v_actor, undo_reason = btrim(p_reason)
  WHERE match_id = p_match_id AND player_id = p_player_id AND undone_at IS NULL
  RETURNING * INTO v_checkin;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check-in aktif pemain tidak ditemukan'; END IF;

  INSERT INTO public.match_player_checkin_audit (match_id, player_id, action, performed_by, reason)
  VALUES (p_match_id, p_player_id, 'UNDO', v_actor, btrim(p_reason));

  RETURN jsonb_build_object(
    'player_id', p_player_id,
    'undone_at', v_checkin.undone_at,
    'undo_reason', v_checkin.undo_reason
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_match_checkin_minimum_before_kickoff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_home_count integer;
  v_away_count integer;
BEGIN
  IF NOT (NEW.status::text = 'in_progress' OR NEW.status_code::text = 'in_progress')
    OR (OLD.status::text = 'in_progress' AND OLD.status_code::text = 'in_progress') THEN
    RETURN NEW;
  END IF;

  IF NEW.home_team_id IS NULL OR NEW.away_team_id IS NULL THEN
    RAISE EXCEPTION 'CHECKIN_MINIMUM_NOT_MET: Kedua tim pertandingan belum ditetapkan';
  END IF;

  SELECT count(DISTINCT checkin_row.player_id)::integer
  INTO v_home_count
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
    AND roster_row.screening_status::text = 'ELIGIBLE';

  SELECT count(DISTINCT checkin_row.player_id)::integer
  INTO v_away_count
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
    AND roster_row.screening_status::text = 'ELIGIBLE';

  IF v_home_count < 5 OR v_away_count < 5 THEN
    RAISE EXCEPTION 'CHECKIN_MINIMUM_NOT_MET: Tim A %/5, Tim B %/5', v_home_count, v_away_count;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_match_checkin_minimum_before_kickoff() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_match_checkin_minimum_before_kickoff_trigger ON public.event_matches;
CREATE TRIGGER enforce_match_checkin_minimum_before_kickoff_trigger
BEFORE UPDATE OF status, status_code ON public.event_matches
FOR EACH ROW EXECUTE FUNCTION public.enforce_match_checkin_minimum_before_kickoff();

DROP POLICY IF EXISTS "Assigned crew and regional admins can update matches" ON public.event_matches;
CREATE POLICY "Assigned crew and regional admins can update matches"
ON public.event_matches FOR UPDATE TO authenticated
USING (
  (
    public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
    AND (SELECT auth.uid()) IN (referee_1_id, referee_2_id, referee_3_id, timekeeper_id)
  )
  OR (SELECT public.is_admin_provinsi(auth.uid()))
  OR match_commissioner_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = event_matches.event_id
      AND (
        (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
        OR (
          public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
          AND (SELECT auth.uid()) IN (event_row.created_by, event_row.organizer_user_id)
        )
      )
  )
)
WITH CHECK (
  (
    public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
    AND (SELECT auth.uid()) IN (referee_1_id, referee_2_id, referee_3_id, timekeeper_id)
  )
  OR (SELECT public.is_admin_provinsi(auth.uid()))
  OR match_commissioner_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = event_matches.event_id
      AND (
        (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
        OR (
          public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
          AND (SELECT auth.uid()) IN (event_row.created_by, event_row.organizer_user_id)
        )
      )
  )
);

REVOKE ALL ON FUNCTION public.get_match_player_checkin_roster_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_match_player_checkin_roster_details_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.check_in_match_player_rpc(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.undo_match_player_checkin_rpc(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_match_player_checkin_roster_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_match_player_checkin_roster_details_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_in_match_player_rpc(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.undo_match_player_checkin_rpc(uuid, uuid, text) TO authenticated;

COMMIT;
-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0016, 0022, 0024, 0026, 0038, 0039, 0040, and 0041 contracts.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required match, event, roster, player, or profile tables are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required AFP authorization helpers are missing';
  END IF;

  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (table_name, column_name) IN (
        ('event_matches', 'home_team_id'), ('event_matches', 'away_team_id'),
        ('event_matches', 'status_code'), ('event_matches', 'referee_1_id'),
        ('event_matches', 'referee_2_id'), ('event_matches', 'referee_3_id'),
        ('event_matches', 'timekeeper_id'), ('events', 'kabupaten_kota_id'),
        ('event_teams', 'status'), ('event_teams', 'roster_locked'),
        ('event_team_rosters', 'player_id'), ('event_team_rosters', 'team_id'),
        ('event_team_rosters', 'screening_status'), ('event_team_rosters', 'jersey_number'),
        ('players', 'barcode_value'), ('players', 'verification_status'), ('players', 'is_verified')
      )
  ) <> 17 THEN
    RAISE EXCEPTION 'Preflight failed: match, team, roster, and verified-player columns differ from expected contracts';
  END IF;

  IF to_regclass('public.match_player_checkins') IS NOT NULL THEN
    IF (
      SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'match_player_checkins'
        AND (column_name, data_type) IN (
          ('id', 'uuid'), ('match_id', 'uuid'), ('roster_id', 'uuid'),
          ('player_id', 'uuid'), ('checked_in_by', 'uuid'), ('checked_in_at', 'timestamp with time zone')
        )
    ) <> 6 THEN
      RAISE EXCEPTION 'Preflight failed: existing match_player_checkins table has an incompatible structure';
    END IF;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.match_player_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.event_matches(id) ON DELETE CASCADE,
  roster_id uuid NOT NULL REFERENCES public.event_team_rosters(id) ON DELETE RESTRICT,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  checked_in_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_match_player_checkins_match_roster UNIQUE (match_id, roster_id),
  CONSTRAINT uq_match_player_checkins_match_player UNIQUE (match_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_match_player_checkins_match_time
  ON public.match_player_checkins (match_id, checked_in_at DESC);

ALTER TABLE public.match_player_checkins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.match_player_checkins FROM PUBLIC, anon, authenticated;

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
  v_match public.event_matches%ROWTYPE;
  v_region_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;

  SELECT kabupaten_kota_id INTO v_region_id
  FROM public.events WHERE id = v_match.event_id;

  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_region_id)
    )
    OR (
      public.has_role(v_actor, 'wasit'::public.app_role)
      AND v_actor IN (v_match.referee_1_id, v_match.referee_2_id, v_match.referee_3_id, v_match.timekeeper_id)
    )
  ) THEN RAISE EXCEPTION 'Anda tidak berwenang melihat check-in pertandingan ini'; END IF;

  RETURN QUERY
  SELECT
    roster_row.id,
    team_row.id,
    team_row.team_name::text,
    player_row.id,
    player_row.full_name::text,
    player_row.player_id_number::text,
    roster_row.jersey_number,
    checkin_row.checked_in_at,
    checker.full_name::text
  FROM public.event_matches AS match_row
  JOIN public.event_teams AS team_row
    ON team_row.id IN (match_row.home_team_id, match_row.away_team_id)
    AND team_row.event_id = match_row.event_id
  JOIN public.event_team_rosters AS roster_row ON roster_row.team_id = team_row.id
  JOIN public.players AS player_row ON player_row.id = roster_row.player_id
  LEFT JOIN public.match_player_checkins AS checkin_row
    ON checkin_row.match_id = match_row.id AND checkin_row.roster_id = roster_row.id
  LEFT JOIN public.profiles AS checker ON checker.id = checkin_row.checked_in_by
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

CREATE OR REPLACE FUNCTION public.check_in_match_player_rpc(p_match_id uuid, p_barcode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_region_id uuid;
  v_player record;
  v_checkin public.match_player_checkins%ROWTYPE;
  v_already_checked_in boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  IF upper(btrim(coalesce(p_barcode, ''))) !~ '^AFP-PL-[0-9]{4}-[0-9]{5}$' THEN
    RAISE EXCEPTION 'Kode ID Card pemain tidak valid';
  END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;

  SELECT kabupaten_kota_id INTO v_region_id
  FROM public.events WHERE id = v_match.event_id;

  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_region_id)
    )
    OR (
      public.has_role(v_actor, 'wasit'::public.app_role)
      AND v_actor IN (v_match.referee_1_id, v_match.referee_2_id, v_match.referee_3_id, v_match.timekeeper_id)
    )
  ) THEN RAISE EXCEPTION 'Anda tidak berwenang melakukan check-in pertandingan ini'; END IF;

  IF v_match.status_code::text NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION 'Check-in hanya tersedia saat pertandingan terjadwal atau berlangsung';
  END IF;

  SELECT
    roster_row.id AS roster_id,
    team_row.id AS team_id,
    team_row.team_name::text AS team_name,
    player_row.id AS player_id,
    player_row.full_name::text AS player_name,
    player_row.player_id_number::text AS player_id_number,
    roster_row.jersey_number
  INTO v_player
  FROM public.event_matches AS match_row
  JOIN public.event_teams AS team_row
    ON team_row.id IN (match_row.home_team_id, match_row.away_team_id)
    AND team_row.event_id = match_row.event_id
  JOIN public.event_team_rosters AS roster_row ON roster_row.team_id = team_row.id
  JOIN public.players AS player_row ON player_row.id = roster_row.player_id
  WHERE match_row.id = p_match_id
    AND player_row.barcode_value = upper(btrim(p_barcode))
    AND player_row.is_verified
    AND player_row.verification_status::text = 'verified'
    AND team_row.status::text = 'OFFICIALLY_APPROVED'
    AND team_row.roster_locked
    AND roster_row.screening_status::text = 'ELIGIBLE'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pemain tidak terdaftar atau belum eligible untuk pertandingan ini';
  END IF;

  INSERT INTO public.match_player_checkins (match_id, roster_id, player_id, checked_in_by)
  VALUES (p_match_id, v_player.roster_id, v_player.player_id, v_actor)
  ON CONFLICT (match_id, player_id) DO NOTHING
  RETURNING * INTO v_checkin;

  IF NOT FOUND THEN
    SELECT * INTO v_checkin
    FROM public.match_player_checkins
    WHERE match_id = p_match_id AND player_id = v_player.player_id;
    v_already_checked_in := true;
  END IF;

  RETURN jsonb_build_object(
    'player_id', v_player.player_id,
    'player_name', v_player.player_name,
    'player_id_number', v_player.player_id_number,
    'team_id', v_player.team_id,
    'team_name', v_player.team_name,
    'jersey_number', v_player.jersey_number,
    'checked_in_at', v_checkin.checked_in_at,
    'checked_in_by_name', (
      SELECT profile_row.full_name::text
      FROM public.profiles AS profile_row
      WHERE profile_row.id = v_checkin.checked_in_by
    ),
    'was_already_checked_in', v_already_checked_in
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_match_player_checkin_roster_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.check_in_match_player_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_match_player_checkin_roster_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_in_match_player_rpc(uuid, text) TO authenticated;

COMMIT;
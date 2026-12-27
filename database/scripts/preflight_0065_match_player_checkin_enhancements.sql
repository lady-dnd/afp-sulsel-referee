-- Read-only preflight for draft 0065. Does not read player identity values.
BEGIN READ ONLY;

DO $$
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
    RAISE EXCEPTION 'Preflight failed: a required match, player, DSP, discipline, or check-in table is missing';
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

  IF NOT coalesce((
    SELECT relrowsecurity
    FROM pg_catalog.pg_class
    WHERE oid = 'public.match_player_checkins'::regclass
  ), false) THEN
    RAISE EXCEPTION 'Preflight failed: RLS is not enabled on match_player_checkins';
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, udt_name, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'events' AND column_name IN ('created_by', 'organizer_user_id'))
    OR (table_name = 'event_matches' AND column_name IN (
      'home_team_id', 'away_team_id', 'status', 'status_code', 'match_commissioner_id'
    ))
    OR (table_name = 'match_player_checkins' AND column_name IN (
      'match_id', 'roster_id', 'player_id', 'checked_in_by', 'checked_in_at',
      'undone_at', 'undone_by', 'undo_reason'
    ))
  )
ORDER BY table_name, ordinal_position;

SELECT
  count(*) FILTER (WHERE checkin_row.undone_at IS NULL)::integer AS active_checkins,
  count(*) FILTER (WHERE checkin_row.undone_at IS NOT NULL)::integer AS previously_undone_checkins,
  count(*) FILTER (
    WHERE checkin_row.undone_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM public.match_lineups AS lineup_row
      WHERE lineup_row.match_id = checkin_row.match_id
        AND lineup_row.player_id = checkin_row.player_id
        AND lineup_row.roster_id = checkin_row.roster_id
    )
  )::integer AS active_checkins_without_dsp
FROM public.match_player_checkins AS checkin_row;

COMMIT;
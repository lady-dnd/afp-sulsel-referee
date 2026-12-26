-- Read-only preflight for draft 0053. Does not inspect player identity values.
DO $$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required match/player tables are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required AFP authorization helpers are missing';
  END IF;

  IF to_regclass('public.match_player_checkins') IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight stopped: match_player_checkins already exists; verify its structure before proceeding';
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'event_matches' AND column_name IN (
      'home_team_id', 'away_team_id', 'status_code', 'referee_1_id',
      'referee_2_id', 'referee_3_id', 'timekeeper_id'
    ))
    OR (table_name = 'event_teams' AND column_name IN ('status', 'roster_locked'))
    OR (table_name = 'event_team_rosters' AND column_name IN (
      'team_id', 'player_id', 'screening_status', 'jersey_number'
    ))
    OR (table_name = 'players' AND column_name IN (
      'barcode_value', 'is_verified', 'verification_status'
    ))
  )
ORDER BY table_name, ordinal_position;
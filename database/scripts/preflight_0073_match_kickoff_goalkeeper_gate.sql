-- Read-only preflight for draft 0073. Does not read player identity values.
BEGIN READ ONLY;

DO $$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.match_player_checkins') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.match_player_checkin_audit') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: a required match, lineup, roster, player, or check-in table is missing';
  END IF;

  IF to_regprocedure('public.enforce_match_checkin_minimum_before_kickoff()') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: the existing kickoff check-in trigger function is missing';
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
        ('event_matches', 'status'), ('event_matches', 'status_code'),
        ('event_matches', 'event_id'), ('event_matches', 'home_team_id'),
        ('event_matches', 'away_team_id'), ('event_matches', 'referee_1_id'),
        ('event_matches', 'finalized_at'),
        ('match_lineups', 'match_id'), ('match_lineups', 'team_id'),
        ('match_lineups', 'player_id'), ('match_lineups', 'roster_id'),
        ('match_lineups', 'position'),
        ('match_player_checkins', 'match_id'), ('match_player_checkins', 'roster_id'),
        ('match_player_checkins', 'player_id'), ('match_player_checkins', 'undone_at'),
        ('event_teams', 'status'), ('event_teams', 'roster_locked'),
        ('events', 'kabupaten_kota_id'),
        ('event_team_rosters', 'screening_status'),
        ('players', 'is_verified'), ('players', 'verification_status'),
          ('match_player_checkin_audit', 'action'), ('match_player_checkin_audit', 'reason'),
          ('match_player_checkins', 'late_entry_replaced_player_id')
      )
        ) <> 25 THEN
    RAISE EXCEPTION 'Preflight failed: kickoff eligibility columns differ from expected contracts';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.match_player_checkin_audit'::regclass
      AND conname = 'match_player_checkin_audit_action_check'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: the existing check-in audit action constraint is missing';
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, udt_name, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'event_matches' AND column_name IN (
      'status', 'status_code', 'home_team_id', 'away_team_id', 'finalized_at'
    ))
    OR (table_name = 'match_lineups' AND column_name IN (
      'match_id', 'team_id', 'roster_id', 'player_id', 'position'
    ))
    OR (table_name = 'match_player_checkins' AND column_name IN (
      'match_id', 'roster_id', 'player_id', 'undone_at'
    ))
  )
ORDER BY table_name, ordinal_position;

SELECT trigger_row.tgname AS trigger_name,
  pg_catalog.pg_get_triggerdef(trigger_row.oid) AS trigger_definition
FROM pg_catalog.pg_trigger AS trigger_row
WHERE NOT trigger_row.tgisinternal
  AND trigger_row.tgrelid IN (
    'public.event_matches'::regclass,
    'public.match_lineups'::regclass,
    'public.match_player_checkins'::regclass
  )
  AND trigger_row.tgname IN (
    'enforce_match_checkin_minimum_before_kickoff_trigger',
    'prevent_match_checkin_changes_after_kickoff_trigger',
    'prevent_match_lineup_changes_after_kickoff_trigger'
  )
ORDER BY trigger_row.tgname;

SELECT conname, pg_catalog.pg_get_constraintdef(oid) AS constraint_definition
FROM pg_catalog.pg_constraint
WHERE conrelid = 'public.match_player_checkin_audit'::regclass
  AND conname = 'match_player_checkin_audit_action_check';

COMMIT;
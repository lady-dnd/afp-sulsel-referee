-- READ-ONLY verification for database/migrations/0024_tournament_entry_and_screening.sql.
-- Run after approved staging application; do not use to test against production secrets.

SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('schools', 'clubs', 'school_managers', 'club_managers', 'player_club_affiliations', 'event_categories', 'event_teams', 'event_team_rosters')
ORDER BY c.relname;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('event_categories', 'event_teams', 'event_team_rosters')
ORDER BY table_name, ordinal_position;

SELECT tablename, indexname, indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('idx_event_categories_event_active', 'idx_event_teams_event_category_status', 'idx_event_team_rosters_team_player_status')
ORDER BY indexname;

SELECT p.proname, p.prosecdef AS is_security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  pg_catalog.pg_get_functiondef(p.oid) AS function_definition
FROM pg_catalog.pg_proc AS p
WHERE p.oid = to_regprocedure('public.validate_team_roster_screening(uuid)');

SELECT policyname, tablename, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('event_categories', 'event_teams', 'event_team_rosters')
ORDER BY tablename, policyname;

-- READ-ONLY verification for database/migrations/0025_tournament_draw_and_schedule.sql.
-- Run after approved staging application; no match personal data is returned.

SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('event_matches', 'event_teams');

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'event_matches' AND column_name IN (
    'category_id', 'home_team_id', 'away_team_id', 'stage_type', 'group_name',
    'court_name', 'round_number', 'home_placeholder', 'away_placeholder'
  )) OR (table_name = 'event_teams' AND column_name IN (
    'group_name', 'seed_number', 'pot_number'
  )))
ORDER BY table_name, ordinal_position;

SELECT tablename, indexname, indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('idx_event_matches_category_stage', 'idx_event_matches_teams', 'idx_event_teams_group')
ORDER BY indexname;

SELECT p.proname, p.prosecdef AS is_security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  pg_catalog.pg_get_functiondef(p.oid) AS function_definition
FROM pg_catalog.pg_proc AS p
WHERE p.oid = to_regprocedure('public.generate_tournament_schedule_rpc(uuid,uuid,text,text[],date,time,integer,integer,integer)');

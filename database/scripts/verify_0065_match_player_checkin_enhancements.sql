-- Read-only metadata verification for draft 0065. Does not read player identity values.
BEGIN READ ONLY;

SELECT
  table_name,
  bool_or(row_security) AS rls_enabled
FROM (
  SELECT
    relation.relname AS table_name,
    relation.relrowsecurity AS row_security
  FROM pg_catalog.pg_class AS relation
  WHERE relation.oid IN (
    to_regclass('public.match_player_checkins'),
    to_regclass('public.match_player_checkin_audit')
  )
) AS secured_tables
GROUP BY table_name
ORDER BY table_name;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('match_player_checkins', 'match_player_checkin_audit')
ORDER BY table_name, ordinal_position;

SELECT
  procedure_row.proname AS routine_name,
  has_function_privilege('anon', procedure_row.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE') AS authenticated_can_execute,
  procedure_row.prosecdef AS security_definer,
  procedure_row.proconfig AS function_settings
FROM pg_catalog.pg_proc AS procedure_row
JOIN pg_catalog.pg_namespace AS namespace_row ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'public'
  AND procedure_row.proname IN (
    'can_operate_match_checkin',
    'get_match_player_checkin_roster_rpc',
    'get_match_player_checkin_roster_details_rpc',
    'check_in_match_player_rpc',
    'undo_match_player_checkin_rpc',
    'enforce_match_checkin_minimum_before_kickoff'
  )
ORDER BY procedure_row.proname;

SELECT trigger_row.tgname AS trigger_name, pg_catalog.pg_get_triggerdef(trigger_row.oid) AS trigger_definition
FROM pg_catalog.pg_trigger AS trigger_row
WHERE trigger_row.tgrelid = 'public.event_matches'::regclass
  AND NOT trigger_row.tgisinternal
  AND trigger_row.tgname = 'enforce_match_checkin_minimum_before_kickoff_trigger';

SELECT policyname, cmd, roles, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public' AND tablename = 'event_matches'
  AND policyname = 'Assigned crew and regional admins can update matches';

SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('match_player_checkins', 'match_player_checkin_audit')
  AND grantee IN ('PUBLIC', 'anon', 'authenticated')
ORDER BY table_name, grantee, privilege_type;

COMMIT;
-- Read-only metadata verification for draft 0053. Does not read check-in or player data.
SELECT
  to_regclass('public.match_player_checkins') IS NOT NULL AS checkin_table_exists,
  coalesce((
    SELECT relrowsecurity
    FROM pg_class
    WHERE oid = to_regclass('public.match_player_checkins')
  ), false) AS rls_enabled;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'match_player_checkins'
ORDER BY ordinal_position;

SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'match_player_checkins'
ORDER BY indexname;

SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'match_player_checkins'
  AND grantee IN ('PUBLIC', 'anon', 'authenticated')
ORDER BY grantee, privilege_type;

SELECT
  procedure_row.proname AS routine_name,
  has_function_privilege('anon', procedure_row.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE') AS authenticated_can_execute,
  procedure_row.prosecdef AS security_definer,
  procedure_row.proconfig AS function_settings
FROM pg_proc AS procedure_row
JOIN pg_namespace AS namespace_row ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'public'
  AND procedure_row.proname IN ('get_match_player_checkin_roster_rpc', 'check_in_match_player_rpc')
ORDER BY procedure_row.proname;
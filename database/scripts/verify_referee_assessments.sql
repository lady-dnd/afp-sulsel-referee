-- Read-only metadata verification for an approved staging deployment.
-- Does not select referee assessment content or personal information.

SELECT
  to_regclass('public.referee_assessments') IS NOT NULL AS table_exists,
  to_regclass('public.referee_performance_index') IS NOT NULL AS performance_view_exists,
  to_regprocedure('public.get_referee_leaderboard(uuid,text)') IS NOT NULL AS leaderboard_rpc_exists;

SELECT c.relname AS object_name, c.relrowsecurity AS row_level_security_enabled
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('referee_assessments', 'referee_performance_index')
ORDER BY c.relname;

SELECT column_name, data_type, is_nullable, is_generated
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'referee_assessments'
ORDER BY ordinal_position;

SELECT policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'referee_assessments'
ORDER BY policyname;

SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name = 'referee_assessments'
  AND grantee IN ('anon', 'authenticated')
ORDER BY grantee, privilege_type;

SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name = 'referee_performance_index'
  AND grantee IN ('anon', 'authenticated')
ORDER BY grantee, privilege_type;

SELECT has_function_privilege('anon', 'public.get_referee_leaderboard(uuid,text)', 'EXECUTE')
  AS anon_can_execute_leaderboard,
  has_function_privilege('authenticated', 'public.get_referee_leaderboard(uuid,text)', 'EXECUTE')
  AS authenticated_can_execute_leaderboard;
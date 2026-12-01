-- READ-ONLY verification for database/migrations/0021_referee_license_fitness_readiness.sql.
-- Run against staging after approved application; does not read referee personal data.

SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY c.relname;

SELECT
  table_name,
  column_name,
  data_type,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY table_name, ordinal_position;

SELECT
  table_name,
  constraint_name,
  constraint_type,
  check_clause
FROM information_schema.table_constraints AS constraint_row
LEFT JOIN information_schema.check_constraints AS check_row
  ON check_row.constraint_schema = constraint_row.constraint_schema
  AND check_row.constraint_name = constraint_row.constraint_name
WHERE constraint_row.constraint_schema = 'public'
  AND constraint_row.table_name IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY constraint_row.table_name, constraint_row.constraint_name;

SELECT
  tablename,
  indexname,
  indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('idx_referee_licenses_user_active', 'idx_referee_fitness_user_date')
ORDER BY indexname;

SELECT
  to_regprocedure('public.get_referee_dispatcher_readiness(uuid,uuid)') AS readiness_rpc,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_catalog.pg_proc AS p
WHERE p.oid = to_regprocedure('public.get_referee_dispatcher_readiness(uuid,uuid)');

SELECT
  p.proname,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_settings,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  pg_catalog.pg_get_functiondef(p.oid) AS function_definition
FROM pg_catalog.pg_proc AS p
WHERE p.oid = to_regprocedure('public.issue_my_referee_card()');

SELECT
  policyname,
  tablename,
  roles,
  cmd,
  qual,
  with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY tablename, policyname;
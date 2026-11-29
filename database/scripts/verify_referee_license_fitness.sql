-- Read-only metadata verification after approved staging deployment.
-- Does not select certificate URLs, personal data, or fitness notes.

SELECT
  to_regclass('public.referee_licenses') IS NOT NULL AS referee_licenses_exists,
  to_regclass('public.referee_fitness_tests') IS NOT NULL AS referee_fitness_tests_exists;

SELECT c.relname AS table_name, c.relrowsecurity AS row_level_security_enabled
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY c.relname;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY table_name, ordinal_position;

SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY tablename, policyname;

SELECT table_name, grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('referee_licenses', 'referee_fitness_tests')
  AND grantee IN ('anon', 'authenticated')
ORDER BY table_name, grantee, privilege_type;
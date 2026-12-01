-- READ-ONLY post-migration verification for database/migrations/0020_referee_assessor_grading_enhancements.sql.
-- Run against staging after approved application. Does not read assessment data.

SELECT
  to_regprocedure('public.get_referee_leaderboard(uuid,text)') AS leaderboard_function,
  to_regprocedure('public.guard_referee_assessment_publication_lock()') AS publication_lock_function,
  to_regclass('public.referee_assessments') AS assessments_table;

SELECT
  p.proname,
  p.prosecdef AS is_security_definer,
  p.provolatile AS volatility,
  p.proconfig AS function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'get_referee_leaderboard',
    'guard_referee_assessment_publication_lock'
  )
ORDER BY p.proname;

SELECT
  t.tgname AS trigger_name,
  t.tgenabled AS trigger_enabled,
  p.proname AS function_name,
  pg_catalog.pg_get_triggerdef(t.oid) AS trigger_definition
FROM pg_catalog.pg_trigger AS t
JOIN pg_catalog.pg_class AS c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_proc AS p ON p.oid = t.tgfoid
WHERE n.nspname = 'public'
  AND c.relname = 'referee_assessments'
  AND t.tgname = 'trg_guard_referee_assessment_publication_lock'
  AND NOT t.tgisinternal;

SELECT pg_catalog.pg_get_functiondef(
  'public.guard_referee_assessment_publication_lock()'::regprocedure
) AS publication_lock_definition;
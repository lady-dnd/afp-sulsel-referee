-- Read-only verification for database/migrations/0033_fix_organization_summary_rpc_varchar_returns.sql.
SELECT
  pg_get_function_result(function_oid) AS result_type,
  has_function_privilege('authenticated', function_oid, 'EXECUTE') AS authenticated_can_execute,
  has_function_privilege('anon', function_oid, 'EXECUTE') AS anon_can_execute,
  position('club.phone::text' IN pg_get_functiondef(function_oid)) > 0 AS club_phone_cast,
  position('club.email::text' IN pg_get_functiondef(function_oid)) > 0 AS club_email_cast,
  position('school.phone::text' IN pg_get_functiondef(function_oid)) > 0 AS school_phone_cast,
  position('school.email::text' IN pg_get_functiondef(function_oid)) > 0 AS school_email_cast
FROM (
  SELECT 'public.get_my_organization_summary_rpc()'::regprocedure AS function_oid
) AS function_info;

SELECT table_name, column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('schools', 'clubs')
  AND column_name IN ('phone', 'email')
ORDER BY table_name, column_name;
-- Read-only verification for database/migrations/0036_organization_verification_status.sql.
SELECT
  has_function_privilege('authenticated', list_oid, 'EXECUTE') AS list_authenticated_can_execute,
  has_function_privilege('anon', list_oid, 'EXECUTE') AS list_anon_can_execute,
  has_function_privilege('authenticated', status_oid, 'EXECUTE') AS status_authenticated_can_execute,
  has_function_privilege('anon', status_oid, 'EXECUTE') AS status_anon_can_execute,
  has_function_privilege('authenticated', legacy_oid, 'EXECUTE') AS legacy_authenticated_can_execute,
  has_function_privilege('anon', legacy_oid, 'EXECUTE') AS legacy_anon_can_execute,
  position('p_status IS NULL' IN pg_get_functiondef(list_oid)) > 0 AS list_rejects_null_status,
  position('Admin Kab/Kota may only read its own region' IN pg_get_functiondef(list_oid)) > 0 AS list_checks_region,
  position('FOR UPDATE' IN pg_get_functiondef(status_oid)) > 0 AS status_locks_entity_row,
  position('verification_status = p_status' IN pg_get_functiondef(status_oid)) > 0 AS status_updates_requested_state
FROM (
  SELECT
    'public.get_organization_verifications(text,text,uuid)'::regprocedure AS list_oid,
    'public.set_entity_verification_status(text,uuid,text,text)'::regprocedure AS status_oid,
    'public.verify_entity_rpc(text,uuid,boolean,text)'::regprocedure AS legacy_oid
) AS functions;

SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('schools', 'clubs')
  AND column_name = 'verification_status'
ORDER BY table_name;

SELECT conrelid::regclass AS table_name, conname, pg_get_constraintdef(oid) AS definition
FROM pg_catalog.pg_constraint
WHERE conname IN (
  'schools_verification_status_valid',
  'schools_verification_status_matches_boolean',
  'clubs_verification_status_valid',
  'clubs_verification_status_matches_boolean'
)
ORDER BY conrelid::regclass::text, conname;
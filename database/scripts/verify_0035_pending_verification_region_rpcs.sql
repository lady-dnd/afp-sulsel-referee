-- Read-only verification for database/migrations/0035_pending_verification_region_rpcs.sql.
SELECT
  has_function_privilege('authenticated', organization_oid, 'EXECUTE') AS organization_authenticated_can_execute,
  has_function_privilege('anon', organization_oid, 'EXECUTE') AS organization_anon_can_execute,
  has_function_privilege('authenticated', player_oid, 'EXECUTE') AS player_authenticated_can_execute,
  has_function_privilege('anon', player_oid, 'EXECUTE') AS player_anon_can_execute,
  position('Admin Kab/Kota may only read its own region' IN pg_get_functiondef(organization_oid)) > 0 AS organization_checks_region,
  position('Admin Kab/Kota may only read its own region' IN pg_get_functiondef(player_oid)) > 0 AS player_checks_region,
  position('public.is_admin_provinsi(caller)' IN pg_get_functiondef(organization_oid)) > 0 AS organization_allows_province,
  position('public.is_admin_provinsi(caller)' IN pg_get_functiondef(player_oid)) > 0 AS player_allows_province
FROM (
  SELECT
    'public.get_pending_organization_verifications(text,uuid)'::regprocedure AS organization_oid,
    'public.get_pending_player_verifications(text,uuid,text)'::regprocedure AS player_oid
) AS functions;

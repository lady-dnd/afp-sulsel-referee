-- Read-only verification for database/migrations/0034_fix_register_organization_rpc_ambiguous_ids.sql.
SELECT
  has_function_privilege('authenticated', school_oid, 'EXECUTE') AS school_authenticated_can_execute,
  has_function_privilege('anon', school_oid, 'EXECUTE') AS school_anon_can_execute,
  has_function_privilege('authenticated', club_oid, 'EXECUTE') AS club_authenticated_can_execute,
  has_function_privilege('anon', club_oid, 'EXECUTE') AS club_anon_can_execute,
  position('INTO v_school_id' IN pg_get_functiondef(school_oid)) > 0 AS school_uses_unambiguous_variable,
  position('INTO v_club_id' IN pg_get_functiondef(club_oid)) > 0 AS club_uses_unambiguous_variable,
  position('VALUES (school_id,' IN pg_get_functiondef(school_oid)) = 0 AS school_old_variable_removed,
  position('VALUES (club_id,' IN pg_get_functiondef(club_oid)) = 0 AS club_old_variable_removed
FROM (
  SELECT
    'public.register_school_rpc(text,text,uuid,text,text,text)'::regprocedure AS school_oid,
    'public.register_club_rpc(text,text,uuid,text,text,text)'::regprocedure AS club_oid
) AS functions;
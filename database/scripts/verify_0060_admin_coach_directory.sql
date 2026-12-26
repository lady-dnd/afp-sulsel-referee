DO $verify$
DECLARE
  v_function record;
BEGIN
  SELECT
    procedure_row.oid,
    procedure_row.oid::regprocedure AS function_signature,
    procedure_row.prosecdef AS is_security_definer,
    coalesce(procedure_row.proconfig @> ARRAY['search_path=public'], false) AS has_fixed_search_path
  INTO v_function
  FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_namespace AS namespace_row
    ON namespace_row.oid = procedure_row.pronamespace
  WHERE namespace_row.nspname = 'public'
    AND procedure_row.proname = 'get_admin_coach_directory_rpc'
    AND pg_catalog.pg_get_function_identity_arguments(procedure_row.oid) =
      'p_region_id uuid, p_status text, p_search text, p_limit integer, p_offset integer';

  IF NOT FOUND THEN RAISE EXCEPTION 'Verification failed: admin coach directory RPC is missing'; END IF;
  IF NOT v_function.is_security_definer OR NOT v_function.has_fixed_search_path THEN
    RAISE EXCEPTION 'Verification failed: RPC must be SECURITY DEFINER with a fixed search_path';
  END IF;
  IF NOT has_function_privilege('authenticated', v_function.oid, 'EXECUTE')
    OR has_function_privilege('anon', v_function.oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: RPC execute grants are not restricted to authenticated';
  END IF;

  RAISE NOTICE 'Verified %: SECURITY DEFINER, fixed search_path, authenticated execute, anon denied',
    v_function.function_signature;
END;
$verify$;
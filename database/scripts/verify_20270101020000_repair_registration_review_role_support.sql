BEGIN;
SET LOCAL statement_timeout = '30s';

DO $verify$
DECLARE
  v_function regprocedure := to_regprocedure('public.submit_registration_review()');
  v_definition text;
BEGIN
  IF v_function IS NULL THEN
    RAISE EXCEPTION 'Verification failed: submit_registration_review() is missing';
  END IF;

  SELECT pg_get_functiondef(v_function) INTO v_definition;
  IF position('v_profile.requested_role = ''pelatih''' IN v_definition) = 0
    OR position('v_profile.requested_role = ''pemantau''' IN v_definition) = 0
    OR position('v_profile.requested_role = ''pemain''' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Verification failed: all registration role branches are not present';
  END IF;

  IF NOT has_function_privilege('authenticated', v_function, 'EXECUTE')
    OR NOT has_function_privilege('service_role', v_function, 'EXECUTE')
    OR has_function_privilege('anon', v_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: submit RPC execute grants are incorrect';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc function_row
    WHERE function_row.oid = v_function
      AND function_row.prosecdef
      AND function_row.proconfig @> ARRAY['search_path=public']
  ) THEN
    RAISE EXCEPTION 'Verification failed: submit RPC security configuration is incorrect';
  END IF;
END;
$verify$;

ROLLBACK;
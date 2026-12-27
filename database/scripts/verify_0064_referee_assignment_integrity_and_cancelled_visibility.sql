BEGIN;
SET LOCAL statement_timeout = '30s';

DO $verify$
DECLARE
  v_conflict_function oid := to_regprocedure('public.has_schedule_conflict(uuid,uuid)');
  v_assignment_function oid := to_regprocedure('public.validate_referee_assignment()');
BEGIN
  IF v_conflict_function IS NULL OR v_assignment_function IS NULL THEN
    RAISE EXCEPTION 'Verification failed: assignment validation functions are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.event_assignments'::regclass
      AND tgname = 'validate_assignment_trigger'
      AND tgenabled = 'O' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Verification failed: assignment validator trigger is missing or disabled';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.event_assignments'::regclass
      AND polname = 'Referees can view their own assignments'
      AND polcmd = 'r'
      AND pg_catalog.strpos(pg_catalog.pg_get_expr(polqual, polrelid), 'deleted_at') > 0
  ) THEN
    RAISE EXCEPTION 'Verification failed: own-assignment read policy is missing or does not preserve soft-delete filtering';
  END IF;

  IF NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=public'] FROM pg_catalog.pg_proc WHERE oid = v_conflict_function)
    OR NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=public'] FROM pg_catalog.pg_proc WHERE oid = v_assignment_function)
    OR has_function_privilege('authenticated', v_conflict_function, 'EXECUTE')
    OR has_function_privilege('anon', v_conflict_function, 'EXECUTE')
    OR has_function_privilege('authenticated', v_assignment_function, 'EXECUTE')
    OR has_function_privilege('anon', v_assignment_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: trigger functions must use a fixed search_path without client EXECUTE grants';
  END IF;

  IF pg_catalog.strpos(pg_catalog.pg_get_functiondef(v_conflict_function), 'deleted_at IS NULL') = 0
    OR pg_catalog.strpos(pg_catalog.pg_get_functiondef(v_conflict_function), 'start_date') = 0
    OR pg_catalog.strpos(pg_catalog.pg_get_functiondef(v_assignment_function), 'REFEREE_FITNESS_FAILED') = 0 THEN
    RAISE EXCEPTION 'Verification failed: conflict definition lacks soft-delete/date overlap or fitness enforcement';
  END IF;

  RAISE NOTICE 'Verified assignment trigger, multi-day soft-delete conflict check, failed-fitness block, and referee-owned cancelled assignment visibility';
END;
$verify$;

ROLLBACK;
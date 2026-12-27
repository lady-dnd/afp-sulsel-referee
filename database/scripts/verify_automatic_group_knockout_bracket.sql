-- Read-only metadata verification for the automatic group-knockout draft.
BEGIN READ ONLY;

DO $$
DECLARE
  v_rpc regprocedure := to_regprocedure(
    'public.generate_group_knockout_schedule_with_constraints_rpc(uuid,uuid,text,text[],date,time,time,integer,integer,integer,integer,jsonb,jsonb)'
  );
BEGIN
  IF v_rpc IS NULL OR to_regclass('public.match_bracket_slots') IS NULL THEN
    RAISE EXCEPTION 'Verification failed: bracket RPC or source table is missing';
  END IF;
  IF NOT coalesce((
    SELECT relrowsecurity FROM pg_catalog.pg_class
    WHERE oid = 'public.match_bracket_slots'::regclass
  ), false) THEN
    RAISE EXCEPTION 'Verification failed: RLS is disabled on match_bracket_slots';
  END IF;
  IF has_table_privilege('anon', 'public.match_bracket_slots', 'SELECT')
    OR has_table_privilege('authenticated', 'public.match_bracket_slots', 'SELECT') THEN
    RAISE EXCEPTION 'Verification failed: client roles can directly read match_bracket_slots';
  END IF;
  IF has_function_privilege('anon', v_rpc, 'EXECUTE')
    OR NOT has_function_privilege('authenticated', v_rpc, 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: bracket RPC grants differ from expected';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.event_matches'::regclass
      AND tgname = 'advance_match_bracket_slots_after_completion'
      AND NOT tgisinternal AND tgenabled = 'O'
  ) THEN
    RAISE EXCEPTION 'Verification failed: bracket progression trigger is missing or disabled';
  END IF;
END;
$$;

SELECT relation.relname AS table_name, relation.relrowsecurity AS rls_enabled,
  has_table_privilege('anon', relation.oid, 'SELECT') AS anon_can_select,
  has_table_privilege('authenticated', relation.oid, 'SELECT') AS authenticated_can_select
FROM pg_catalog.pg_class AS relation
WHERE relation.oid = to_regclass('public.match_bracket_slots');

SELECT procedure_row.proname, pg_catalog.pg_get_function_identity_arguments(procedure_row.oid) AS arguments,
  procedure_row.prosecdef AS security_definer,
  has_function_privilege('anon', procedure_row.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE') AS authenticated_can_execute,
  procedure_row.proconfig AS function_settings
FROM pg_catalog.pg_proc AS procedure_row
JOIN pg_catalog.pg_namespace AS namespace_row ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'public'
  AND procedure_row.proname IN (
    'generate_group_knockout_schedule_with_constraints_rpc',
    'advance_match_bracket_slots'
  )
ORDER BY procedure_row.proname;

SELECT trigger_row.tgname, trigger_row.tgenabled,
  pg_catalog.pg_get_triggerdef(trigger_row.oid) AS trigger_definition
FROM pg_catalog.pg_trigger AS trigger_row
WHERE trigger_row.tgrelid = 'public.event_matches'::regclass
  AND trigger_row.tgname = 'advance_match_bracket_slots_after_completion'
  AND NOT trigger_row.tgisinternal;

SELECT source_type, slot_side, count(*)::integer AS slots,
  count(*) FILTER (WHERE resolved_at IS NULL)::integer AS unresolved_slots
FROM public.match_bracket_slots
GROUP BY source_type, slot_side
ORDER BY source_type, slot_side;

COMMIT;
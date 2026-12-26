-- Read-only metadata verification for draft 0055; no participant values are read.
SELECT
  procedure_row.proname AS function_name,
  procedure_row.prosecdef AS security_definer,
  procedure_row.proconfig AS function_settings,
  has_function_privilege('anon', procedure_row.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc AS procedure_row
JOIN pg_namespace AS namespace_row ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'public'
  AND procedure_row.proname IN (
    'get_event_tournament_registration_context_rpc',
    'get_event_registration_entities_rpc',
    'get_event_registration_roster_rpc',
    'submit_tournament_entry_rpc',
    'validate_team_roster_screening'
  )
ORDER BY procedure_row.proname;

SELECT
  namespace_row.nspname AS function_schema,
  procedure_row.proname AS function_name,
  procedure_row.prosecdef AS security_definer,
  procedure_row.proconfig AS function_settings,
  has_function_privilege('anon', procedure_row.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE') AS authenticated_can_execute,
  has_schema_privilege('anon', namespace_row.oid, 'USAGE') AS anon_schema_usage,
  has_schema_privilege('authenticated', namespace_row.oid, 'USAGE') AS authenticated_schema_usage
FROM pg_proc AS procedure_row
JOIN pg_namespace AS namespace_row ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'afp_tournament_private'
  AND procedure_row.proname = 'resolve_registration_manager_user';
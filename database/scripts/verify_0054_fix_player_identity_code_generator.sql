-- Read-only metadata verification for draft 0054; no player data is read.
SELECT
  namespace_row.nspname AS function_schema,
  procedure_row.proname AS function_name,
  procedure_row.prosecdef AS security_definer,
  procedure_row.proconfig AS function_settings,
  procedure_row.prosrc LIKE '%v_registration_year integer%'
    AND position(E'\n  registration_year integer;' IN procedure_row.prosrc) = 0 AS variable_is_unambiguous,
  has_function_privilege('anon', procedure_row.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc AS procedure_row
JOIN pg_namespace AS namespace_row ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'player_private'
  AND procedure_row.proname = 'generate_player_identity_codes';

SELECT
  trigger_row.tgname,
  trigger_row.tgenabled,
  trigger_row.tgfoid = 'player_private.generate_player_identity_codes()'::regprocedure::oid AS uses_repaired_function
FROM pg_trigger AS trigger_row
WHERE trigger_row.tgrelid = 'public.players'::regclass
  AND trigger_row.tgname = 'players_generate_identity_codes'
  AND NOT trigger_row.tgisinternal;
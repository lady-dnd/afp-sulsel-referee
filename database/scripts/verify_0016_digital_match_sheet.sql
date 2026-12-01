-- Read-only metadata audit after the approved 0016 draft is applied to staging.
BEGIN READ ONLY;

SELECT
  relation_name,
  to_regclass('public.' || relation_name) IS NOT NULL AS table_exists,
  COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || relation_name)), false) AS rls_enabled
FROM (VALUES ('event_matches'), ('match_incidents')) AS expected(relation_name)
ORDER BY relation_name;

SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('event_matches', 'match_incidents')
  AND column_name IN (
    'scheduled_kickoff', 'score_a', 'score_b', 'fouls_a_half_1', 'fouls_b_half_1',
    'fouls_a_half_2', 'fouls_b_half_2', 'status_code', 'current_period',
    'finalized_at', 'finalized_by', 'match_commissioner_id', 'stage_round',
    'referee_1_id', 'referee_2_id', 'referee_3_id', 'timekeeper_id',
    'team', 'player_name', 'period', 'incident_type_code', 'recorded_by', 'notes'
  )
ORDER BY table_name, ordinal_position;

SELECT
  prosecdef AS is_security_definer,
  proconfig AS function_settings,
  proacl AS function_acl
FROM pg_proc
WHERE oid = to_regprocedure('public.finalize_digital_match_sheet(uuid,uuid,text)');

SELECT typname AS enum_name, enumlabel AS enum_value
FROM pg_type
JOIN pg_enum ON pg_enum.enumtypid = pg_type.oid
JOIN pg_namespace ON pg_namespace.oid = pg_type.typnamespace
WHERE pg_namespace.nspname = 'public'
  AND typname IN ('match_status', 'match_period', 'incident_type')
ORDER BY typname, enumsortorder;

SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('event_matches', 'match_incidents')
ORDER BY tablename, policyname;

SELECT
  has_table_privilege('anon', 'public.event_matches', 'SELECT') AS anon_can_read_matches,
  has_table_privilege('anon', 'public.match_incidents', 'SELECT') AS anon_can_read_incidents,
  has_table_privilege('authenticated', 'public.event_matches', 'SELECT') AS authenticated_can_read_matches,
  has_table_privilege('authenticated', 'public.match_incidents', 'SELECT') AS authenticated_can_read_incidents,
  has_table_privilege('authenticated', 'public.event_matches', 'INSERT') AS authenticated_can_insert_matches,
  has_table_privilege('authenticated', 'public.event_matches', 'UPDATE') AS authenticated_can_update_matches,
  has_table_privilege('authenticated', 'public.event_matches', 'DELETE') AS authenticated_can_delete_matches,
  has_table_privilege('authenticated', 'public.match_incidents', 'INSERT') AS authenticated_can_insert_incidents,
  has_table_privilege('authenticated', 'public.match_incidents', 'UPDATE') AS authenticated_can_update_incidents,
  has_table_privilege('authenticated', 'public.match_incidents', 'DELETE') AS authenticated_can_delete_incidents;

SELECT
  has_function_privilege('service_role', 'public.finalize_digital_match_sheet(uuid,uuid,text)', 'EXECUTE') AS service_role_can_finalize,
  has_function_privilege('authenticated', 'public.finalize_digital_match_sheet(uuid,uuid,text)', 'EXECUTE') AS authenticated_can_finalize_directly;

SELECT
  trigger_row.tgname AS trigger_name,
  relation_row.relname AS table_name,
  function_row.proname AS function_name
FROM pg_trigger AS trigger_row
JOIN pg_class AS relation_row ON relation_row.oid = trigger_row.tgrelid
JOIN pg_proc AS function_row ON function_row.oid = trigger_row.tgfoid
JOIN pg_namespace AS schema_row ON schema_row.oid = relation_row.relnamespace
WHERE schema_row.nspname = 'public'
  AND NOT trigger_row.tgisinternal
  AND relation_row.relname IN ('event_matches', 'match_incidents')
ORDER BY relation_row.relname, trigger_row.tgname;

COMMIT;

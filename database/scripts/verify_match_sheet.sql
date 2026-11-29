-- Read-only verification after the approved 0013 draft has been applied to staging.

SELECT
  relation_name,
  COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || relation_name)), false) AS rls_enabled,
  to_regclass('public.' || relation_name) IS NOT NULL AS table_exists
FROM (VALUES ('event_matches'), ('match_incidents')) AS expected(relation_name)
ORDER BY relation_name;

SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('event_matches', 'match_incidents')
ORDER BY table_name, ordinal_position;

SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('event_matches', 'match_incidents')
ORDER BY tablename, policyname;

SELECT
  has_table_privilege('anon', 'public.event_matches', 'SELECT') AS anon_can_read_matches,
  has_table_privilege('anon', 'public.match_incidents', 'SELECT') AS anon_can_read_incidents,
  has_table_privilege('anon', 'public.event_matches', 'INSERT,UPDATE,DELETE') AS anon_has_match_write,
  has_table_privilege('anon', 'public.match_incidents', 'INSERT,UPDATE,DELETE') AS anon_has_incident_write,
  has_column_privilege('authenticated', 'public.event_matches', 'status', 'UPDATE') AS authenticated_can_update_status,
  has_column_privilege('authenticated', 'public.event_matches', 'referee_1_id', 'UPDATE') AS authenticated_can_reassign_officials;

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

SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'public'
  AND tablename IN ('event_matches', 'match_incidents')
ORDER BY tablename;
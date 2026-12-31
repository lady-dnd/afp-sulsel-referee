-- Read-only verification after draft 0074 is approved and applied to staging.
BEGIN;
SET TRANSACTION READ ONLY;

SELECT to_regclass('public.match_lineup_change_requests') AS request_table,
  to_regprocedure('public.request_match_lineup_change_rpc(uuid,uuid,jsonb)') AS request_rpc,
  to_regprocedure('public.get_match_lineup_change_status_rpc(uuid,uuid)') AS team_status_rpc,
  to_regprocedure('public.get_pending_match_lineup_change_requests_rpc(uuid)') AS review_queue_rpc,
  to_regprocedure('public.review_match_lineup_change_rpc(uuid,text,text)') AS review_rpc,
  to_regprocedure('public.enforce_match_lineup_submission_deadline()') AS cutoff_trigger_function;

SELECT table_row.relrowsecurity AS rls_enabled,
  has_table_privilege('authenticated', 'public.match_lineup_change_requests', 'SELECT') AS authenticated_select,
  has_table_privilege('authenticated', 'public.match_lineup_change_requests', 'INSERT') AS authenticated_insert,
  has_table_privilege('authenticated', 'public.match_lineup_change_requests', 'UPDATE') AS authenticated_update,
  has_table_privilege('authenticated', 'public.match_lineup_change_requests', 'DELETE') AS authenticated_delete
FROM pg_catalog.pg_class table_row
JOIN pg_catalog.pg_namespace schema_row ON schema_row.oid = table_row.relnamespace
WHERE schema_row.nspname = 'public'
  AND table_row.relname = 'match_lineup_change_requests';

SELECT trigger_row.tgname, trigger_row.tgenabled
FROM pg_catalog.pg_trigger trigger_row
WHERE trigger_row.tgrelid = 'public.match_lineups'::regclass
  AND NOT trigger_row.tgisinternal
  AND trigger_row.tgname IN (
    'prevent_match_lineup_changes_after_kickoff_trigger',
    'enforce_match_lineup_submission_deadline_trigger'
  )
ORDER BY trigger_row.tgname;

SELECT routine_row.proname, has_function_privilege('authenticated', routine_row.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('anon', routine_row.oid, 'EXECUTE') AS anon_execute
FROM pg_catalog.pg_proc routine_row
JOIN pg_catalog.pg_namespace schema_row ON schema_row.oid = routine_row.pronamespace
WHERE schema_row.nspname = 'public'
  AND routine_row.proname IN (
    'request_match_lineup_change_rpc',
    'get_match_lineup_change_status_rpc',
    'get_pending_match_lineup_change_requests_rpc',
    'review_match_lineup_change_rpc'
  )
ORDER BY routine_row.proname;

SELECT index_row.indexrelid::regclass AS index_name, pg_catalog.pg_get_indexdef(index_row.indexrelid) AS definition
FROM pg_catalog.pg_index index_row
WHERE index_row.indexrelid IN (
  to_regclass('public.idx_match_lineup_change_requests_match_status_time'),
  to_regclass('public.uq_match_lineup_change_requests_pending_team')
)
ORDER BY index_row.indexrelid::regclass::text;

ROLLBACK;
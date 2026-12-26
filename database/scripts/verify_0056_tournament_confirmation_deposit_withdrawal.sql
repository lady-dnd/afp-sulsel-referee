-- Read-only metadata verification for draft 0056; no proof paths or participant details are selected.
SELECT
  relation_row.relname AS table_name,
  relation_row.relrowsecurity AS rls_enabled,
  relation_row.relforcerowsecurity AS force_rls
FROM pg_class AS relation_row
JOIN pg_namespace AS namespace_row ON namespace_row.oid = relation_row.relnamespace
WHERE namespace_row.nspname = 'public'
  AND relation_row.relname IN (
    'event_team_registration_candidates',
    'event_team_deposit_submissions',
    'event_team_withdrawal_reviews'
  )
ORDER BY relation_row.relname;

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
    'create_tournament_registration_candidate_rpc',
    'get_my_tournament_registration_candidates_rpc',
    'respond_tournament_registration_candidate_rpc',
    'get_my_tournament_registration_teams_rpc',
    'get_manager_tournament_team_rpc',
    'get_manager_tournament_roster_rpc',
    'get_manager_team_roster_candidates_rpc',
    'save_manager_tournament_roster_rpc',
    'save_manager_tournament_officials_rpc',
    'submit_team_deposit_proof_rpc',
    'review_team_deposit_rpc',
    'withdraw_tournament_team_rpc',
    'resolve_tournament_withdrawal_deposit_rpc'
  )
ORDER BY procedure_row.proname;

SELECT
  bucket.id,
  bucket.public,
  bucket.file_size_limit,
  bucket.allowed_mime_types
FROM storage.buckets AS bucket
WHERE bucket.id = 'tournament-payment-proofs';

SELECT policy_row.policyname, policy_row.tablename, policy_row.cmd
FROM pg_policies AS policy_row
WHERE (policy_row.schemaname = 'storage'
    AND policy_row.tablename = 'objects'
    AND policy_row.policyname IN (
      'Tournament team managers upload deposit proofs',
      'Tournament managers and event officials read deposit proofs',
      'Assigned event organizers read cross-region team permits'
    ))
  OR (policy_row.schemaname = 'public'
    AND policy_row.tablename IN ('event_team_registration_candidates', 'event_team_deposit_submissions', 'event_team_withdrawal_reviews'))
ORDER BY policy_row.schemaname, policy_row.tablename, policy_row.policyname;

SELECT
  index_row.indexrelid::regclass AS index_name,
  pg_get_indexdef(index_row.indexrelid) AS index_definition
FROM pg_index AS index_row
WHERE index_row.indrelid = 'public.event_teams'::regclass
  AND index_row.indexrelid::regclass::text LIKE 'uq_event_category_%_registration'
ORDER BY index_row.indexrelid::regclass::text;
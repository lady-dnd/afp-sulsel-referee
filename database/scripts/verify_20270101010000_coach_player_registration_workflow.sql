SELECT conname, pg_catalog.pg_get_constraintdef(oid) AS definition
FROM pg_catalog.pg_constraint
WHERE conrelid = 'public.registration_documents'::regclass
  AND conname = 'registration_documents_type_check';

SELECT routine_name
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'can_approve_registration',
    'submit_registration_review',
    'upsert_registration_document',
    'approve_registration',
    'respond_affiliation_request_rpc'
  )
ORDER BY routine_name;

SELECT trigger_name, event_manipulation, action_timing
FROM information_schema.triggers
WHERE event_object_schema = 'public'
  AND event_object_table = 'registration_submissions'
ORDER BY trigger_name;

SELECT tablename, indexname
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('players_user_id_unique_idx', 'tournament_official_directory_user_id_unique_idx')
ORDER BY indexname;

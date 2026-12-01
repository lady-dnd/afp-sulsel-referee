-- READ-ONLY post-migration verification for database/migrations/0018_event_recommendation.sql.
-- Run against staging after an approved application. Does not read applicant values.

WITH expected(column_name) AS (
  VALUES
    ('applicant_name'),
    ('applicant_phone'),
    ('applicant_email'),
    ('applicant_organization'),
    ('recommendation_token'),
    ('recommendation_number')
)
SELECT
  expected.column_name,
  columns.data_type,
  columns.is_nullable,
  (columns.data_type = 'text') AS has_expected_type
FROM expected
LEFT JOIN information_schema.columns AS columns
  ON columns.table_schema = 'public'
  AND columns.table_name = 'events'
  AND columns.column_name = expected.column_name
ORDER BY expected.column_name;

SELECT
  indexname,
  indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND (
    (tablename = 'events' AND indexname = 'idx_events_recommendation_token')
    OR (tablename = 'issued_documents' AND indexname = 'idx_issued_documents_one_event_recommendation')
  );

SELECT
  p.proname,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('verify_official_document', 'generate_official_document_number')
ORDER BY p.proname;

SELECT
  policyname,
  roles,
  cmd,
  qual
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename = 'issued_documents'
  AND policyname = 'Event creators can view their event issued documents';

SELECT
  has_table_privilege('authenticated', 'public.issued_documents', 'SELECT') AS authenticated_can_select_issued_documents,
  has_table_privilege('anon', 'public.issued_documents', 'SELECT') AS anon_can_select_issued_documents,
  has_function_privilege('anon', 'public.verify_official_document(text)', 'EXECUTE') AS anon_can_verify_by_token,
  has_function_privilege('authenticated', 'public.verify_official_document(text)', 'EXECUTE') AS authenticated_can_verify_by_token;

SELECT pg_catalog.pg_get_functiondef('public.verify_official_document(text)'::regprocedure) AS verify_function_definition;
-- READ-ONLY preflight for database/migrations/0018_event_recommendation.sql.
-- Run against an approved staging clone; output contains schema metadata only.

SELECT
  to_regclass('public.events') AS events_table,
  to_regclass('public.issued_documents') AS issued_documents_table,
  to_regprocedure('public.issue_official_document(text,text,uuid,jsonb,text,uuid)') AS issue_document_rpc,
  to_regprocedure('public.verify_official_document(text)') AS verify_document_rpc,
  to_regprocedure('public.generate_official_document_number(text,integer)') AS document_number_generator;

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
  CASE
    WHEN columns.column_name IS NULL THEN 'will be added'
    WHEN columns.data_type = 'text' THEN 'compatible'
    ELSE 'TYPE MISMATCH: stop and review'
  END AS preflight_status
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
  AND tablename = 'events'
  AND indexname = 'idx_events_recommendation_token';

SELECT
  policyname,
  roles,
  cmd,
  qual
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename = 'issued_documents'
ORDER BY policyname;

SELECT
  policyname,
  roles,
  cmd,
  qual
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename = 'events'
  AND cmd = 'SELECT'
ORDER BY policyname;

SELECT
  has_table_privilege('authenticated', 'public.events', 'SELECT') AS authenticated_can_select_events,
  has_table_privilege('anon', 'public.events', 'SELECT') AS anon_can_select_events;

SELECT
  document_type,
  source_entity_type,
  source_entity_id,
  count(*) AS existing_document_count
FROM public.issued_documents
WHERE document_type = 'event_recommendation'
  AND source_entity_type = 'events'
GROUP BY document_type, source_entity_type, source_entity_id
HAVING count(*) > 1
ORDER BY source_entity_id;

SELECT
  has_table_privilege('authenticated', 'public.issued_documents', 'SELECT') AS authenticated_can_select_issued_documents,
  has_table_privilege('anon', 'public.issued_documents', 'SELECT') AS anon_can_select_issued_documents,
  has_function_privilege('anon', 'public.verify_official_document(text)', 'EXECUTE') AS anon_can_verify_by_token,
  has_function_privilege('authenticated', 'public.verify_official_document(text)', 'EXECUTE') AS authenticated_can_verify_by_token;
-- Run only against an isolated test database after the approval migration is applied.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(13);

SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.match_sheet_referee_approvals'::regclass),
  'approval records have row level security enabled'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('anon', 'public.match_sheet_referee_approvals', 'SELECT'),
  'anon cannot read referee approval rows directly'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('authenticated', 'public.match_sheet_referee_approvals', 'SELECT'),
  'authenticated cannot read referee approval rows directly'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('anon', 'public.match_sheet_referee_approvals', 'INSERT,UPDATE,DELETE'),
  'anon cannot mutate referee approval rows directly'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('authenticated', 'public.match_sheet_referee_approvals', 'INSERT,UPDATE,DELETE'),
  'authenticated cannot mutate referee approval rows directly'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.approve_match_sheet(uuid)', 'EXECUTE'),
  'anon cannot submit a referee approval'
);
SELECT extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.approve_match_sheet(uuid)', 'EXECUTE'),
  'authenticated callers can submit an approval for server-side authorization'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.get_match_sheet_approval_status(uuid)', 'EXECUTE'),
  'anon cannot read internal approval status'
);
SELECT extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.get_match_sheet_approval_status(uuid)', 'EXECUTE'),
  'authenticated callers can request authorized approval status'
);
SELECT extensions.ok(
  pg_catalog.has_function_privilege('anon', 'public.verify_match_sheet_document(text)', 'EXECUTE'),
  'anon can verify a QR token without reading source tables'
);
SELECT extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.verify_match_sheet_document(text)', 'EXECUTE'),
  'authenticated callers can verify a QR token'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.build_match_sheet_public_snapshot(uuid)', 'EXECUTE'),
  'anon cannot call the internal snapshot builder'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('authenticated', 'public.build_match_sheet_public_snapshot(uuid)', 'EXECUTE'),
  'authenticated callers cannot call the internal snapshot builder'
);

SELECT * FROM extensions.finish();
ROLLBACK;
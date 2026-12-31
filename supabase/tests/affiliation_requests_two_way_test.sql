BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(10);

SELECT extensions.ok(to_regclass('public.affiliation_requests') IS NOT NULL, 'affiliation requests table exists');
SELECT extensions.ok(to_regprocedure('public.create_affiliation_request_rpc(text,text,uuid,uuid,text)') IS NOT NULL, 'subject request RPC exists');
SELECT extensions.ok(to_regprocedure('public.create_affiliation_invitation_rpc(text,uuid,text,uuid,uuid,text)') IS NOT NULL, 'organization invitation RPC exists');
SELECT extensions.ok(to_regprocedure('public.respond_affiliation_request_rpc(uuid,text)') IS NOT NULL, 'response RPC exists');
SELECT extensions.ok(to_regprocedure('public.list_affiliation_requests_rpc()') IS NOT NULL, 'request listing RPC exists');

SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.affiliation_requests'::regclass),
  'affiliation requests RLS is enabled'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('anon', 'public.affiliation_requests', 'SELECT'),
  'anon cannot directly select affiliation requests'
);
SELECT extensions.ok(
  pg_catalog.has_table_privilege('authenticated', 'public.affiliation_requests', 'SELECT'),
  'authenticated can list visible affiliation requests through policy'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('authenticated', 'public.affiliation_requests', 'INSERT'),
  'authenticated cannot directly insert affiliation requests'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.respond_affiliation_request_rpc(uuid,text)', 'EXECUTE'),
  'anon cannot respond to affiliation requests'
);

SELECT * FROM extensions.finish();
ROLLBACK;

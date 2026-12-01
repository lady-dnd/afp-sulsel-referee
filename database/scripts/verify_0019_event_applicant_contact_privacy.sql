-- READ-ONLY post-migration verification for database/migrations/0019_protect_applicant_contact_privacy.sql.
-- Run against staging after approved application; does not read contact values.

SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname = 'event_applicant_contacts';

SELECT
  column_name,
  data_type,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'event_applicant_contacts'
ORDER BY ordinal_position;

SELECT
  indexname,
  indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'event_applicant_contacts';

SELECT
  policyname,
  roles,
  cmd,
  qual,
  with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename = 'event_applicant_contacts'
ORDER BY policyname;

SELECT
  has_table_privilege('anon', 'public.event_applicant_contacts', 'SELECT') AS anon_can_select_contacts,
  has_table_privilege('anon', 'public.event_applicant_contacts', 'INSERT') AS anon_can_insert_contacts,
  has_table_privilege('authenticated', 'public.event_applicant_contacts', 'SELECT') AS authenticated_can_select_contacts,
  has_table_privilege('authenticated', 'public.event_applicant_contacts', 'INSERT') AS authenticated_can_insert_contacts,
  has_table_privilege('authenticated', 'public.event_applicant_contacts', 'UPDATE') AS authenticated_can_update_contacts,
  has_table_privilege('authenticated', 'public.event_applicant_contacts', 'DELETE') AS authenticated_can_delete_contacts;

SELECT
  t.tgname AS trigger_name,
  p.proname AS function_name,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_settings,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute_function
FROM pg_catalog.pg_trigger AS t
JOIN pg_catalog.pg_class AS c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_proc AS p ON p.oid = t.tgfoid
WHERE n.nspname = 'public'
  AND c.relname = 'events'
  AND t.tgname = 'capture_event_applicant_contact'
  AND NOT t.tgisinternal;

SELECT
  count(*) FILTER (WHERE applicant_phone IS NOT NULL) AS events_with_legacy_phone,
  count(*) FILTER (WHERE applicant_email IS NOT NULL) AS events_with_legacy_email
FROM public.events;

SELECT count(*) AS stored_contact_rows
FROM public.event_applicant_contacts;
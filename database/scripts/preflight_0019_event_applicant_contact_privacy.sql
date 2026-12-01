-- READ-ONLY preflight for database/migrations/0019_protect_applicant_contact_privacy.sql.
-- Run against an approved staging clone; never prints contact values.

SELECT
  to_regclass('public.events') AS events_table,
  to_regclass('public.event_applicant_contacts') AS contact_table,
  to_regprocedure('public.is_admin_provinsi(uuid)') AS admin_provinsi_helper,
  to_regprocedure('public.has_role(uuid,public.app_role)') AS role_helper,
  to_regprocedure('public.get_user_kabupaten_kota(uuid)') AS user_region_helper,
  to_regprocedure('public.capture_event_applicant_contact()') AS legacy_write_guard;

WITH expected(column_name, expected_type) AS (
  VALUES
    ('applicant_phone', 'text'),
    ('applicant_email', 'text')
)
SELECT
  expected.column_name,
  columns.data_type,
  columns.is_nullable,
  CASE
    WHEN columns.column_name IS NULL THEN 'MISSING: stop and review'
    WHEN columns.data_type = expected.expected_type THEN 'compatible'
    ELSE 'TYPE MISMATCH: stop and review'
  END AS preflight_status
FROM expected
LEFT JOIN information_schema.columns AS columns
  ON columns.table_schema = 'public'
  AND columns.table_name = 'events'
  AND columns.column_name = expected.column_name
ORDER BY expected.column_name;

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
  count(*) FILTER (WHERE applicant_phone IS NOT NULL) AS events_with_legacy_phone,
  count(*) FILTER (WHERE applicant_email IS NOT NULL) AS events_with_legacy_email
FROM public.events;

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
  has_table_privilege('anon', to_regclass('public.event_applicant_contacts'), 'SELECT') AS anon_can_select_contacts,
  has_table_privilege('anon', to_regclass('public.event_applicant_contacts'), 'INSERT') AS anon_can_insert_contacts,
  has_table_privilege('authenticated', to_regclass('public.event_applicant_contacts'), 'SELECT') AS authenticated_can_select_contacts,
  has_table_privilege('authenticated', to_regclass('public.event_applicant_contacts'), 'INSERT') AS authenticated_can_insert_contacts,
  has_table_privilege('authenticated', to_regclass('public.event_applicant_contacts'), 'UPDATE') AS authenticated_can_update_contacts,
  has_table_privilege('authenticated', to_regclass('public.event_applicant_contacts'), 'DELETE') AS authenticated_can_delete_contacts;
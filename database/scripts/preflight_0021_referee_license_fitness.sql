-- READ-ONLY preflight for database/migrations/0021_referee_license_fitness_readiness.sql.
-- Run against an approved staging clone; does not read personal or assessment values.

SELECT
  to_regclass('public.profiles') AS profiles_table,
  to_regclass('public.events') AS events_table,
  to_regclass('public.event_assignments') AS event_assignments_table,
  to_regclass('public.referee_licenses') AS referee_licenses_table,
  to_regclass('public.referee_fitness_tests') AS referee_fitness_tests_table,
  to_regclass('public.referee_cards') AS referee_cards_table,
  to_regprocedure('public.issue_my_referee_card()') AS self_issue_card_rpc,
  to_regprocedure('public.has_role(uuid,public.app_role)') AS role_helper,
  to_regprocedure('public.is_admin_provinsi(uuid)') AS province_admin_helper,
  to_regprocedure('public.is_same_region(uuid,uuid)') AS region_helper;

SELECT
  table_name,
  column_name,
  data_type,
  udt_name,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('profiles', 'events', 'event_assignments', 'referee_licenses', 'referee_fitness_tests')
  AND column_name IN (
    'id', 'user_id', 'license_level', 'certificate_number', 'issued_date', 'expiry_date',
    'verified_by', 'is_active', 'created_at', 'test_date', 'test_type', 'level_achieved',
    'distance_meters', 'status', 'assessor_id', 'kabupaten_kota_id', 'start_date', 'end_date',
    'referee_id', 'event_id'
  )
ORDER BY table_name, ordinal_position;

SELECT
  table_name,
  constraint_name,
  constraint_type
FROM information_schema.table_constraints
WHERE constraint_schema = 'public'
  AND table_name IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY table_name, constraint_name;

SELECT
  tablename,
  indexname,
  indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY tablename, indexname;

SELECT
  policyname,
  tablename,
  roles,
  cmd,
  qual,
  with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('referee_licenses', 'referee_fitness_tests')
ORDER BY tablename, policyname;

SELECT
  has_table_privilege('anon', to_regclass('public.referee_licenses'), 'SELECT') AS anon_can_read_licenses,
  has_table_privilege('authenticated', to_regclass('public.referee_licenses'), 'SELECT') AS authenticated_can_read_licenses,
  has_table_privilege('authenticated', to_regclass('public.referee_fitness_tests'), 'SELECT') AS authenticated_can_read_fitness_tests;
-- Read-only verification for database/migrations/0038_tournament_categories_and_event_config.sql.
SELECT
  column_name,
  data_type,
  numeric_precision,
  numeric_scale,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'event_categories'
  AND column_name IN (
    'registration_fee',
    'match_duration_minutes',
    'extra_time_minutes',
    'break_duration_minutes',
    'yellow_card_fine',
    'red_card_fine',
    'description'
  )
ORDER BY column_name;

SELECT
  policy_row.polname,
  policy_row.polcmd,
  policy_row.polroles::regrole[] AS roles,
  pg_catalog.pg_get_expr(policy_row.polqual, policy_row.polrelid) AS using_expression,
  pg_catalog.pg_get_expr(policy_row.polwithcheck, policy_row.polrelid) AS check_expression
FROM pg_catalog.pg_policy AS policy_row
WHERE policy_row.polrelid = 'public.event_categories'::regclass
ORDER BY policy_row.polname;

SELECT
  has_table_privilege('anon', 'public.event_categories', 'SELECT') AS anon_can_read_categories,
  has_table_privilege('authenticated', 'public.event_categories', 'INSERT') AS authenticated_can_insert,
  has_table_privilege('authenticated', 'public.event_categories', 'UPDATE') AS authenticated_can_update,
  has_table_privilege('authenticated', 'public.event_categories', 'DELETE') AS authenticated_can_delete,
  has_function_privilege('anon', 'public.get_event_categories_with_stats_rpc(uuid)', 'EXECUTE') AS anon_can_read_public_stats,
  has_function_privilege('authenticated', 'public.get_event_categories_with_stats_rpc(uuid)', 'EXECUTE') AS authenticated_can_read_stats,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.event_teams'::regclass
      AND trigger_row.tgname = 'validate_event_team_category_capacity'
      AND NOT trigger_row.tgisinternal
  ) AS category_capacity_guard_exists,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.event_categories'::regclass
      AND trigger_row.tgname = 'prevent_event_category_delete_with_teams'
      AND NOT trigger_row.tgisinternal
  ) AS category_delete_guard_exists,
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.event_categories'::regclass
      AND constraint_row.conname = 'event_categories_registration_fee_nonnegative'
      AND constraint_row.convalidated
  ) AS registration_fee_constraint_validated,
  position(
    'player_row.date_of_birth < category_row.min_birth_date'
    IN pg_catalog.pg_get_functiondef('public.validate_team_roster_screening(uuid)'::regprocedure)
  ) > 0 AS screening_checks_oldest_allowed_birth_date,
  position(
    'player_row.date_of_birth > category_row.max_birth_date'
    IN pg_catalog.pg_get_functiondef('public.validate_team_roster_screening(uuid)'::regprocedure)
  ) > 0 AS screening_checks_youngest_allowed_birth_date,
  position(
    'category_row.max_teams'
    IN pg_catalog.pg_get_functiondef('public.validate_event_team_category_capacity()'::regprocedure)
  ) > 0 AS capacity_guard_checks_category_limit,
  position(
    'team_records_count'
    IN pg_catalog.pg_get_function_result('public.get_event_categories_with_stats_rpc(uuid)'::regprocedure)
  ) > 0 AS stats_rpc_reports_linked_team_rows;
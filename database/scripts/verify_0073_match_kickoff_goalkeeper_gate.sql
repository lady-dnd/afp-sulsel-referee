-- Read-only metadata verification for draft 0073. Does not read player identity values.
BEGIN READ ONLY;

SELECT procedure_row.proname AS routine_name,
  procedure_row.prosecdef AS security_definer,
  procedure_row.proconfig AS function_settings,
  has_function_privilege('anon', procedure_row.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE') AS authenticated_can_execute,
  position('CHECKIN_GOALKEEPER_NOT_MET' IN pg_catalog.pg_get_functiondef(procedure_row.oid)) > 0
    AS requires_checked_in_goalkeeper,
  position('MATCH_EMERGENCY_GK_REQUIRES_REFEREE_1' IN pg_catalog.pg_get_functiondef(procedure_row.oid)) > 0
    AS restricts_emergency_goalkeeper_to_referee_1_or_admin,
  position('LATE_ENTRY_APPROVED' IN pg_catalog.pg_get_functiondef(procedure_row.oid)) > 0
    AS supports_audited_late_entry_approval,
  position('NOT coalesce((' IN pg_catalog.pg_get_functiondef(procedure_row.oid)) > 0
    AS late_entry_authorization_fails_closed,
  position('FOR UPDATE' IN pg_catalog.pg_get_functiondef(procedure_row.oid)) > 0
    AS serializes_match_write
FROM pg_catalog.pg_proc AS procedure_row
JOIN pg_catalog.pg_namespace AS namespace_row ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'public'
  AND procedure_row.proname IN (
    'enforce_match_checkin_minimum_before_kickoff',
    'prevent_match_lineup_and_checkin_changes_after_kickoff',
    'check_in_match_player_rpc',
    'approve_late_match_player_entry_rpc',
    'get_match_player_checkin_roster_details_rpc'
  )
ORDER BY procedure_row.proname;

SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'match_player_checkins'
  AND column_name IN (
    'checkin_phase', 'late_entry_approved_at', 'late_entry_approved_by',
    'late_entry_replaced_player_id'
  )
ORDER BY ordinal_position;

SELECT conname, pg_catalog.pg_get_constraintdef(oid) AS constraint_definition
FROM pg_catalog.pg_constraint
WHERE conrelid = 'public.match_player_checkin_audit'::regclass
  AND conname = 'match_player_checkin_audit_action_check';

SELECT relation_row.relname AS table_name, trigger_row.tgname AS trigger_name,
  pg_catalog.pg_get_triggerdef(trigger_row.oid) AS trigger_definition
FROM pg_catalog.pg_trigger AS trigger_row
JOIN pg_catalog.pg_class AS relation_row ON relation_row.oid = trigger_row.tgrelid
WHERE NOT trigger_row.tgisinternal
  AND relation_row.oid IN (
    'public.event_matches'::regclass,
    'public.match_lineups'::regclass,
    'public.match_player_checkins'::regclass
  )
  AND trigger_row.tgname IN (
    'enforce_match_checkin_minimum_before_kickoff_trigger',
    'prevent_match_checkin_changes_after_kickoff_trigger',
    'prevent_match_lineup_changes_after_kickoff_trigger'
  )
ORDER BY relation_row.relname, trigger_row.tgname;

COMMIT;
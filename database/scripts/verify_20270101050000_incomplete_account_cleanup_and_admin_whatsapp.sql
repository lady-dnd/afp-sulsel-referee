BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = '';

DO $verify$
DECLARE
  v_profile_columns integer;
BEGIN
  SELECT count(*) INTO v_profile_columns
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'profiles'
    AND (column_name, data_type) IN (
      ('incomplete_warned_at', 'timestamp with time zone'),
      ('incomplete_cleanup_after', 'timestamp with time zone'),
      ('incomplete_cleanup_claimed_at', 'timestamp with time zone'),
      ('incomplete_cleanup_status', 'text'),
      ('incomplete_cleanup_reason', 'text')
    );
  IF v_profile_columns <> 5 THEN RAISE EXCEPTION 'Verification failed: incomplete profile lifecycle columns do not match'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_incomplete_cleanup_status_check'
  ) THEN RAISE EXCEPTION 'Verification failed: cleanup status constraint is missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_profiles_incomplete_warning_due')
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_profiles_incomplete_cleanup_due') THEN
    RAISE EXCEPTION 'Verification failed: cleanup indexes are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index
    WHERE indexrelid = 'public.idx_profiles_incomplete_warning_due'::regclass
      AND indpred IS NOT NULL
      AND pg_catalog.pg_get_expr(indpred, indrelid) LIKE '%incomplete_warned_at IS NULL%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index
    WHERE indexrelid = 'public.idx_profiles_incomplete_cleanup_due'::regclass
      AND indpred IS NOT NULL
      AND pg_catalog.pg_get_expr(indpred, indrelid) LIKE '%incomplete_cleanup_after IS NOT NULL%'
  ) THEN RAISE EXCEPTION 'Verification failed: cleanup indexes are not partial on the intended predicates'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.profiles'::regclass
      AND tgname = 'trg_reset_incomplete_account_cleanup_when_complete'
      AND tgenabled = 'O'
  ) THEN RAISE EXCEPTION 'Verification failed: profile completion reset trigger is missing or disabled'; END IF;
  IF NOT (
    SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.admin_whatsapp_notifications'::regclass
  ) OR NOT (
    SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.account_cleanup_audit_logs'::regclass
  ) THEN RAISE EXCEPTION 'Verification failed: RLS is not enabled on private tracking tables'; END IF;
  IF pg_catalog.has_table_privilege('authenticated', 'public.admin_whatsapp_notifications', 'INSERT,UPDATE,DELETE')
    OR pg_catalog.has_table_privilege('authenticated', 'public.account_cleanup_audit_logs', 'INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'Verification failed: authenticated users retain write privileges';
  END IF;
  IF pg_catalog.has_function_privilege('authenticated', 'public.resolve_admin_whatsapp_recipients(uuid)', 'EXECUTE')
    OR NOT pg_catalog.has_function_privilege('service_role', 'public.resolve_admin_whatsapp_recipients(uuid)', 'EXECUTE')
    OR pg_catalog.has_function_privilege('authenticated', 'public.claim_incomplete_account_warning(uuid)', 'EXECUTE')
    OR NOT pg_catalog.has_function_privilege('service_role', 'public.claim_incomplete_account_warning(uuid)', 'EXECUTE')
    OR pg_catalog.has_function_privilege('authenticated', 'public.claim_due_incomplete_account_cleanup(uuid)', 'EXECUTE')
    OR NOT pg_catalog.has_function_privilege('service_role', 'public.claim_due_incomplete_account_cleanup(uuid)', 'EXECUTE')
    OR pg_catalog.has_function_privilege('authenticated', 'public.claim_admin_whatsapp_notification(uuid)', 'EXECUTE')
    OR NOT pg_catalog.has_function_privilege('service_role', 'public.claim_admin_whatsapp_notification(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: service-only RPC grants are incorrect';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc
    WHERE oid = 'public.reset_incomplete_account_cleanup_when_complete()'::regprocedure
      AND prosecdef
      AND 'search_path=public' = ANY(coalesce(proconfig, ARRAY[]::text[]))
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc
    WHERE oid = 'public.resolve_admin_whatsapp_recipients(uuid)'::regprocedure
      AND prosecdef
      AND 'search_path=public' = ANY(coalesce(proconfig, ARRAY[]::text[]))
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc
    WHERE oid = 'public.claim_admin_whatsapp_notification(uuid)'::regprocedure
      AND prosecdef
      AND 'search_path=public' = ANY(coalesce(proconfig, ARRAY[]::text[]))
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc
    WHERE oid = 'public.claim_incomplete_account_warning(uuid)'::regprocedure
      AND prosecdef
      AND 'search_path=public' = ANY(coalesce(proconfig, ARRAY[]::text[]))
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc
    WHERE oid = 'public.claim_due_incomplete_account_cleanup(uuid)'::regprocedure
      AND prosecdef
      AND 'search_path=public' = ANY(coalesce(proconfig, ARRAY[]::text[]))
  ) THEN RAISE EXCEPTION 'Verification failed: security definer/search_path configuration is incorrect'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.admin_whatsapp_notifications'::regclass
      AND conname = 'admin_whatsapp_notifications_recipient_unique'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%(notification_type, entity_id, recipient_phone_hash)%'
  ) THEN RAISE EXCEPTION 'Verification failed: admin notification idempotency constraint is missing'; END IF;
END;
$verify$;

ROLLBACK;
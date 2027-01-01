BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = '';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.account_registration_contacts') IS NULL
    OR to_regclass('public.referee_contacts') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: profile, role, or private WhatsApp contact dependencies are missing';
  END IF;
  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required administrator authorization helpers are missing';
  END IF;
  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('profiles', 'id'), ('profiles', 'created_at'), ('profiles', 'is_profile_complete'),
      ('profiles', 'registration_status'), ('profiles', 'kabupaten_kota_id'),
      ('user_roles', 'user_id'), ('user_roles', 'role'),
      ('account_registration_contacts', 'user_id'), ('account_registration_contacts', 'whatsapp_number'),
      ('referee_contacts', 'referee_id'), ('referee_contacts', 'whatsapp_number')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN RAISE EXCEPTION 'Preflight failed: one or more required columns are missing'; END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name IN ('incomplete_warned_at', 'incomplete_cleanup_after', 'incomplete_cleanup_claimed_at', 'incomplete_cleanup_status', 'incomplete_cleanup_reason')
  ) THEN RAISE EXCEPTION 'Preflight failed: incomplete cleanup profile columns already exist and need structural review'; END IF;
  IF to_regclass('public.admin_whatsapp_notifications') IS NOT NULL
    OR to_regclass('public.account_cleanup_audit_logs') IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: cleanup notification objects already exist and need structural review';
  END IF;
END;
$preflight$;

ROLLBACK;
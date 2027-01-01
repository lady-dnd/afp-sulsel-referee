BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = '';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL OR to_regclass('public.user_roles') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: profiles or user_roles is missing';
  END IF;
  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required authorization helpers are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'kabupaten_kota_id'
  ) OR (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_roles' AND column_name IN ('user_id', 'role')
  ) <> 2 THEN
    RAISE EXCEPTION 'Preflight failed: regional role authorization columns are missing';
  END IF;
END;
$preflight$;

ROLLBACK;

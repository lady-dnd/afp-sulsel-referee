-- Read-only preflight for 20261230060000_add_quiz_bank_video_test_stage2.sql

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL OR to_regclass('public.user_roles') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.profiles or public.user_roles is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum enum_value
    JOIN pg_type enum_type ON enum_type.oid = enum_value.enumtypid
    WHERE enum_type.typname = 'app_role'
      AND enum_value.enumlabel = 'super_admin'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: super_admin app_role is missing';
  END IF;

  IF to_regclass('public.quiz_questions') IS NOT NULL
     OR to_regclass('public.quiz_packages') IS NOT NULL
     OR to_regclass('public.video_test_assets') IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: quiz assessment objects already exist; inspect structure before applying';
  END IF;
END;
$$;

SELECT
  schemaname,
  tablename,
  tableowner
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename LIKE 'quiz_%'
   OR tablename = 'video_test_assets';

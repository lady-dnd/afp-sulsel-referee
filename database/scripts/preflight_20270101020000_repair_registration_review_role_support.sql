BEGIN;
SET LOCAL statement_timeout = '30s';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.registration_submissions') IS NULL
    OR to_regclass('public.registration_documents') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.school_managers') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: registration review dependencies are missing';
  END IF;
  IF to_regprocedure('public.submit_registration_review()') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: submit_registration_review() is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name IN ('requested_role', 'registration_status', 'registration_review_status', 'is_profile_complete')
    GROUP BY table_schema, table_name
    HAVING count(*) = 4
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required registration profile columns are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registration_submissions'
      AND column_name IN ('user_id', 'status', 'payload', 'submitted_at', 'revision_reason', 'reviewed_at', 'reviewed_by', 'updated_at')
    GROUP BY table_schema, table_name
    HAVING count(*) = 8
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required registration submission columns are missing';
  END IF;
END;
$preflight$;

ROLLBACK;
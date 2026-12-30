BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'registration_review_status'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: registration_review_status is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'registration_review_notes'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: registration_review_notes is missing';
  END IF;
END;
$preflight$;

GRANT SELECT (registration_review_status, registration_review_notes)
  ON TABLE public.profiles TO authenticated, anon;

COMMIT;

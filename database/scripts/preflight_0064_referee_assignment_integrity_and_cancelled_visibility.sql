BEGIN;
SET LOCAL statement_timeout = '30s';

DO $preflight$
BEGIN
  IF to_regclass('public.event_assignments') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.referee_fitness_tests') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: assignment validation tables are missing';
  END IF;

  IF to_regprocedure('public.has_schedule_conflict(uuid,uuid)') IS NULL
    OR to_regprocedure('public.is_event_approved(uuid)') IS NULL
    OR to_regprocedure('public.is_referee_active(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: assignment validation helpers are missing';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.event_assignments'::regclass) THEN
    RAISE EXCEPTION 'Preflight failed: RLS is not enabled on public.event_assignments';
  END IF;

  IF (
    SELECT pg_catalog.count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events'
      AND (column_name, udt_name) IN (
        ('date', 'date'), ('start_date', 'date'), ('end_date', 'date'),
        ('status', 'text'), ('deleted_at', 'timestamptz')
      )
  ) <> 5 OR (
    SELECT pg_catalog.count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_assignments'
      AND (column_name, udt_name) IN (
        ('event_id', 'uuid'), ('referee_id', 'uuid'),
        ('status', 'text'), ('deleted_at', 'timestamptz')
      )
  ) <> 4 OR (
    SELECT pg_catalog.count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'referee_fitness_tests'
      AND (column_name, udt_name) IN (
        ('user_id', 'uuid'), ('test_date', 'date'), ('status', 'varchar'), ('created_at', 'timestamptz')
      )
  ) <> 4 THEN
    RAISE EXCEPTION 'Preflight failed: event dates, soft-delete, or fitness fields differ from the expected contract';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.event_assignments'::regclass
      AND polname = 'Admins can view all assignments'
      AND polcmd = 'r'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: expected assignment admin/owner read policy is missing';
  END IF;
END;
$preflight$;

SELECT 'Preflight passed: assignment tables, date fields, fitness status, RLS, and authorization helpers are ready' AS result;
ROLLBACK;
-- DRAFT OFFLINE: approval and staging verification required before use.
-- Depends on the event_assignments, referee fitness, and event authorization contracts.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.event_assignments') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.referee_fitness_tests') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: assignment, event, profile, or fitness tables are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_event_approved(uuid)') IS NULL
    OR to_regprocedure('public.is_referee_active(uuid)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: assignment authorization helpers are missing';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.event_assignments'::regclass) THEN
    RAISE EXCEPTION 'Preflight failed: RLS is not enabled on public.event_assignments';
  END IF;

  IF (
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
    WHERE table_schema = 'public' AND table_name = 'events'
      AND (column_name, udt_name) IN (
        ('id', 'uuid'), ('date', 'date'), ('start_date', 'date'),
        ('end_date', 'date'), ('status', 'text'), ('deleted_at', 'timestamptz')
      )
  ) <> 6 OR (
    SELECT pg_catalog.count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'referee_fitness_tests'
      AND (column_name, udt_name) IN (
        ('user_id', 'uuid'), ('test_date', 'date'), ('status', 'varchar')
      )
  ) <> 3 THEN
    RAISE EXCEPTION 'Preflight failed: assignment dates, soft-delete, or fitness columns differ from the expected contract';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.has_schedule_conflict(_referee_id uuid, _event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_start date;
  target_end date;
BEGIN
  SELECT
    COALESCE(target_event.start_date, target_event.date),
    COALESCE(target_event.end_date, target_event.start_date, target_event.date)
  INTO target_start, target_end
  FROM public.events AS target_event
  WHERE target_event.id = _event_id
    AND target_event.deleted_at IS NULL;

  IF target_start IS NULL OR target_end IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.event_assignments AS assignment
    JOIN public.events AS assigned_event ON assigned_event.id = assignment.event_id
    WHERE assignment.referee_id = _referee_id
      AND assignment.event_id <> _event_id
      AND assignment.deleted_at IS NULL
      AND assignment.status IN ('pending', 'confirmed')
      AND assigned_event.deleted_at IS NULL
      AND COALESCE(assigned_event.start_date, assigned_event.date) <= target_end
      AND COALESCE(assigned_event.end_date, assigned_event.start_date, assigned_event.date) >= target_start
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_schedule_conflict(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_referee_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  latest_fitness_status text;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NEW.status NOT IN ('pending', 'confirmed') THEN
    RETURN NEW;
  END IF;

  PERFORM 1
  FROM public.profiles AS referee_profile
  WHERE referee_profile.id = NEW.referee_id
  FOR UPDATE;

  IF NOT EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = NEW.event_id
      AND event_row.status = 'DISETUJUI'
      AND event_row.deleted_at IS NULL
  ) OR NOT public.is_event_approved(NEW.event_id) THEN
    RAISE EXCEPTION 'Cannot assign referee to unapproved or deleted event';
  END IF;

  IF NOT public.is_referee_active(NEW.referee_id) THEN
    RAISE EXCEPTION 'Cannot assign inactive referee';
  END IF;

  SELECT fitness.status::text
  INTO latest_fitness_status
  FROM public.referee_fitness_tests AS fitness
  WHERE fitness.user_id = NEW.referee_id
  ORDER BY fitness.test_date DESC, fitness.created_at DESC
  LIMIT 1;

  IF latest_fitness_status = 'failed' THEN
    RAISE EXCEPTION 'REFEREE_FITNESS_FAILED';
  END IF;

  IF public.has_schedule_conflict(NEW.referee_id, NEW.event_id) THEN
    RAISE EXCEPTION 'Referee has schedule conflict on overlapping dates';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_referee_assignment() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS validate_assignment_trigger ON public.event_assignments;
DROP TRIGGER IF EXISTS validate_referee_assignment_trigger ON public.event_assignments;
CREATE TRIGGER validate_assignment_trigger
BEFORE INSERT OR UPDATE OF event_id, referee_id, status ON public.event_assignments
FOR EACH ROW EXECUTE FUNCTION public.validate_referee_assignment();

DROP POLICY IF EXISTS "Referees can view their own assignments" ON public.event_assignments;
CREATE POLICY "Referees can view their own assignments"
ON public.event_assignments FOR SELECT TO authenticated
USING (
  referee_id = (SELECT auth.uid())
  AND deleted_at IS NULL
);

COMMIT;
-- Verification for 0043 draft migration.
-- Run against staging only after applying 0043.

DO $$
BEGIN
  IF to_regprocedure('public.validate_event_organizer()') IS NULL THEN
    RAISE EXCEPTION 'Missing public.validate_event_organizer()';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.events'::regclass
      AND tgname = 'validate_event_organizer'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Missing validate_event_organizer trigger on public.events';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.events'::regclass
      AND attname = 'organizer_user_id'
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Missing public.events.organizer_user_id';
  END IF;
END $$;

SELECT
  trigger_name,
  event_manipulation,
  action_timing,
  action_orientation
FROM information_schema.triggers
WHERE trigger_schema = 'public'
  AND event_object_table = 'events'
  AND trigger_name = 'validate_event_organizer';

SELECT pg_catalog.count(*) AS panitia_events_still_unlinked
FROM public.events AS event_row
WHERE event_row.organizer_user_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.user_roles AS user_role
    WHERE user_role.user_id = event_row.created_by
      AND user_role.role = 'panitia'::public.app_role
  );

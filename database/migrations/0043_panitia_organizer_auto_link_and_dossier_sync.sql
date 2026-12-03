-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0037 event organizer account link and 0042 tournament scopes.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: events, profiles, roles, or authorization functions are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.events'::regclass
      AND attname = 'organizer_user_id'
      AND NOT attisdropped
  ) THEN
    ALTER TABLE public.events ADD COLUMN organizer_user_id uuid;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.validate_event_organizer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
  caller_is_panitia boolean;
  caller_is_admin_kabupaten boolean;
BEGIN
  caller_is_panitia := public.has_role(caller, 'panitia'::public.app_role);
  caller_is_admin_kabupaten := public.has_role(caller, 'admin_kab_kota'::public.app_role);

  IF TG_OP = 'INSERT' THEN
    IF caller_is_panitia THEN
      IF NEW.organizer_user_id IS NULL THEN
        NEW.organizer_user_id := caller;
      ELSIF NEW.organizer_user_id IS DISTINCT FROM caller THEN
        RAISE EXCEPTION 'Panitia may only submit an event under its own active account';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM public.user_roles AS user_role
        JOIN public.profiles AS profile ON profile.id = user_role.user_id
        WHERE user_role.user_id = caller
          AND user_role.role = 'panitia'::public.app_role
          AND profile.is_active IS DISTINCT FROM false
          AND profile.deleted_at IS NULL
          AND (profile.registration_status = 'approved' OR profile.registration_status IS NULL)
      ) THEN
        RAISE EXCEPTION 'Caller must be an active, approved panitia account';
      END IF;

      NEW.organizer_user_id := caller;
      RETURN NEW;
    END IF;

    IF public.is_admin_provinsi(caller) THEN
      IF NEW.organizer_user_id IS NULL THEN
        RAISE EXCEPTION 'Admin Provinsi must select a panitia organizer';
      END IF;
    ELSIF caller_is_admin_kabupaten THEN
      -- Regional admins may omit the organizer; if supplied, it must be an active panitia account.
      NULL;
    ELSE
      -- Other caller roles may submit only without cross-account delegation.
      IF NEW.organizer_user_id IS NOT NULL AND NEW.organizer_user_id IS DISTINCT FROM caller THEN
        RAISE EXCEPTION 'Only the caller or an authorized administrator may assign an event organizer';
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.organizer_user_id IS DISTINCT FROM OLD.organizer_user_id
      AND NOT public.is_admin_provinsi(caller)
      AND caller IS NOT NULL THEN
      RAISE EXCEPTION 'Only Admin Provinsi may change an event organizer';
    END IF;
  END IF;

  IF NEW.organizer_user_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_roles AS user_role
      JOIN public.profiles AS profile ON profile.id = user_role.user_id
      WHERE user_role.user_id = NEW.organizer_user_id
        AND user_role.role = 'panitia'::public.app_role
        AND profile.is_active IS DISTINCT FROM false
        AND profile.deleted_at IS NULL
        AND (profile.registration_status = 'approved' OR profile.registration_status IS NULL)
    ) THEN
    RAISE EXCEPTION 'Selected event organizer must be an active, approved panitia account';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_event_organizer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_event_organizer() TO authenticated;

DROP TRIGGER IF EXISTS validate_event_organizer ON public.events;
CREATE TRIGGER validate_event_organizer
BEFORE INSERT OR UPDATE OF organizer_user_id ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.validate_event_organizer();

UPDATE public.events AS event_row
SET organizer_user_id = event_row.created_by
WHERE event_row.organizer_user_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.user_roles AS user_role
    WHERE user_role.user_id = event_row.created_by
      AND user_role.role = 'panitia'::public.app_role
  );

COMMIT;

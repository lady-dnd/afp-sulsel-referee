-- DRAFT OFFLINE: link province-created events and recommendation documents to a panitia account.
-- Apply only through the approved Lovable/database workflow.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.event_applicant_contacts') IS NULL
    OR to_regclass('public.issued_documents') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_admin(uuid)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: event, account, document, or authorization objects are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'events'
      AND column_name = 'organizer_user_id'
      AND data_type <> 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: events.organizer_user_id must be uuid';
  END IF;

  IF EXISTS (
    SELECT required.column_name
    FROM (VALUES
      ('profiles', 'id'),
      ('profiles', 'full_name'),
      ('profiles', 'email'),
      ('profiles', 'kabupaten_kota_id'),
      ('profiles', 'is_active'),
      ('profiles', 'deleted_at'),
      ('profiles', 'registration_status'),
      ('user_roles', 'user_id'),
      ('user_roles', 'role'),
      ('events', 'id'),
      ('events', 'created_by'),
      ('events', 'applicant_name'),
      ('event_applicant_contacts', 'event_id'),
      ('issued_documents', 'source_entity_type'),
      ('issued_documents', 'source_entity_id'),
      ('issued_documents', 'document_type'),
      ('issued_documents', 'issued_by')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required organizer-link columns are missing';
  END IF;
END;
$$;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS organizer_user_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.events'::regclass
      AND conname = 'events_organizer_user_id_fkey'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_organizer_user_id_fkey
      FOREIGN KEY (organizer_user_id)
      REFERENCES public.profiles(id)
      ON DELETE SET NULL
      NOT VALID;
  END IF;
END;
$$;

ALTER TABLE public.events
  VALIDATE CONSTRAINT events_organizer_user_id_fkey;

CREATE INDEX IF NOT EXISTS idx_events_organizer_user_id
  ON public.events (organizer_user_id)
  WHERE organizer_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_roles_role_user_id
  ON public.user_roles (role, user_id);

CREATE OR REPLACE FUNCTION public.search_event_organizers(p_search text DEFAULT NULL)
RETURNS TABLE(
  id uuid,
  full_name text,
  email text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
  search_term text := NULLIF(btrim(p_search), '');
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.is_admin_provinsi(caller) THEN
    RAISE EXCEPTION 'Only Admin Provinsi may search event organizers';
  END IF;

  RETURN QUERY
  SELECT
    profile.id,
    profile.full_name::text,
    profile.email::text,
    profile.kabupaten_kota_id,
    region.name::text
  FROM public.user_roles AS user_role
  JOIN public.profiles AS profile ON profile.id = user_role.user_id
  LEFT JOIN public.kabupaten_kota AS region ON region.id = profile.kabupaten_kota_id
  WHERE user_role.role = 'panitia'::public.app_role
    AND profile.is_active IS DISTINCT FROM false
    AND profile.deleted_at IS NULL
    AND (profile.registration_status = 'approved' OR profile.registration_status IS NULL)
    AND (
      search_term IS NULL
      OR profile.full_name ILIKE '%' || search_term || '%'
      OR coalesce(profile.email, '') ILIKE '%' || search_term || '%'
    )
  ORDER BY profile.full_name
  LIMIT 30;
END;
$$;

REVOKE ALL ON FUNCTION public.search_event_organizers(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_event_organizers(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_event_organizer()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
BEGIN
  IF TG_OP = 'INSERT'
    AND public.is_admin_provinsi(caller)
    AND NEW.organizer_user_id IS NULL THEN
    RAISE EXCEPTION 'Admin Provinsi must select a panitia organizer';
  END IF;

  IF NEW.organizer_user_id IS NULL THEN RETURN NEW; END IF;

  IF caller IS NULL OR NOT public.is_admin_provinsi(caller) THEN
    RAISE EXCEPTION 'Only Admin Provinsi may assign an event organizer';
  END IF;

  IF NOT EXISTS (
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

DROP TRIGGER IF EXISTS validate_event_organizer ON public.events;
CREATE TRIGGER validate_event_organizer
BEFORE INSERT OR UPDATE OF organizer_user_id ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.validate_event_organizer();

DROP POLICY IF EXISTS "Admins and event creators can view applicant contacts"
  ON public.event_applicant_contacts;
CREATE POLICY "Admins and event creators can view applicant contacts"
  ON public.event_applicant_contacts
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id = event_applicant_contacts.event_id
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid())
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
        )
    )
  );

DROP POLICY IF EXISTS "Event creators can view their event issued documents"
  ON public.issued_documents;
CREATE POLICY "Event creators can view their event issued documents"
  ON public.issued_documents
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = issued_by
    OR public.is_admin((SELECT auth.uid()))
    OR (
      source_entity_type = 'events'
      AND EXISTS (
        SELECT 1
        FROM public.events AS event_row
        WHERE event_row.id = issued_documents.source_entity_id
          AND (
            event_row.created_by = (SELECT auth.uid())
            OR event_row.organizer_user_id = (SELECT auth.uid())
          )
      )
    )
  );

COMMIT;
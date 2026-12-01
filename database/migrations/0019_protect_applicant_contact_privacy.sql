-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on public.events, public.is_admin_provinsi(uuid), public.has_role(uuid, public.app_role),
-- and public.get_user_kabupaten_kota(uuid).
-- Keeps legacy event columns nullable for a staged rollout; application code must stop writing them.
-- Backup/restore, RLS matrix, Data API exposure, and reviewer approval are required before application.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE IF NOT EXISTS public.event_applicant_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL UNIQUE REFERENCES public.events(id) ON DELETE CASCADE,
  applicant_phone text,
  applicant_email text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

INSERT INTO public.event_applicant_contacts (event_id, applicant_phone, applicant_email)
SELECT id, applicant_phone, applicant_email
FROM public.events
WHERE applicant_phone IS NOT NULL OR applicant_email IS NOT NULL
ON CONFLICT (event_id) DO UPDATE SET
  applicant_phone = coalesce(EXCLUDED.applicant_phone, event_applicant_contacts.applicant_phone),
  applicant_email = coalesce(EXCLUDED.applicant_email, event_applicant_contacts.applicant_email),
  updated_at = now();

UPDATE public.events
SET applicant_phone = NULL,
    applicant_email = NULL
WHERE applicant_phone IS NOT NULL OR applicant_email IS NOT NULL;

REVOKE ALL ON TABLE public.event_applicant_contacts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.event_applicant_contacts TO authenticated;

ALTER TABLE public.event_applicant_contacts ENABLE ROW LEVEL SECURITY;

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
      FROM public.events AS e
      WHERE e.id = event_applicant_contacts.event_id
        AND (
          e.created_by = (SELECT auth.uid())
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND e.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
        )
    )
  );

DROP POLICY IF EXISTS "Admins and event creators can insert applicant contacts"
  ON public.event_applicant_contacts;
CREATE POLICY "Admins and event creators can insert applicant contacts"
  ON public.event_applicant_contacts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1
      FROM public.events AS e
      WHERE e.id = event_applicant_contacts.event_id
        AND (
          e.created_by = (SELECT auth.uid())
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND e.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
        )
    )
  );

DROP POLICY IF EXISTS "Admins and event creators can update applicant contacts"
  ON public.event_applicant_contacts;
CREATE POLICY "Admins and event creators can update applicant contacts"
  ON public.event_applicant_contacts
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1
      FROM public.events AS e
      WHERE e.id = event_applicant_contacts.event_id
        AND (
          e.created_by = (SELECT auth.uid())
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND e.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
        )
    )
  )
  WITH CHECK (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1
      FROM public.events AS e
      WHERE e.id = event_applicant_contacts.event_id
        AND (
          e.created_by = (SELECT auth.uid())
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND e.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.capture_event_applicant_contact()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.applicant_phone IS NOT NULL OR NEW.applicant_email IS NOT NULL THEN
    INSERT INTO public.event_applicant_contacts (event_id, applicant_phone, applicant_email)
    VALUES (NEW.id, NEW.applicant_phone, NEW.applicant_email)
    ON CONFLICT (event_id) DO UPDATE SET
      applicant_phone = coalesce(EXCLUDED.applicant_phone, public.event_applicant_contacts.applicant_phone),
      applicant_email = coalesce(EXCLUDED.applicant_email, public.event_applicant_contacts.applicant_email),
      updated_at = now();

    UPDATE public.events
    SET applicant_phone = NULL,
        applicant_email = NULL
    WHERE id = NEW.id;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_event_applicant_contact() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS capture_event_applicant_contact ON public.events;
CREATE TRIGGER capture_event_applicant_contact
AFTER INSERT OR UPDATE OF applicant_phone, applicant_email ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.capture_event_applicant_contact();

COMMIT;
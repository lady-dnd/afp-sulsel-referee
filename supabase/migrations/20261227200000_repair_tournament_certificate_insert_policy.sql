BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.tournament_certificates') IS NULL
    OR to_regclass('public.events') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament certificate dependencies are missing';
  END IF;
END;
$$;

ALTER TABLE public.tournament_certificates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tournament_certificates FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tournament_certificates TO authenticated;

DROP POLICY IF EXISTS "Authorized organizers can issue certificates" ON public.tournament_certificates;
CREATE POLICY "Authorized organizers can issue certificates"
  ON public.tournament_certificates FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id = tournament_certificates.event_id
        AND event_row.status::text = 'DISETUJUI'
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
          )
        )
    )
  );

DROP POLICY IF EXISTS "Authorized organizers can update certificates" ON public.tournament_certificates;
CREATE POLICY "Authorized organizers can update certificates"
  ON public.tournament_certificates FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id = tournament_certificates.event_id
        AND event_row.status::text = 'DISETUJUI'
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id = tournament_certificates.event_id
        AND event_row.status::text = 'DISETUJUI'
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
          )
        )
    )
  );

COMMIT;

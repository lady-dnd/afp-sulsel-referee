BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DROP POLICY IF EXISTS "Event flyer upload by authorized managers" ON storage.objects;
CREATE POLICY "Event flyer upload by authorized managers"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'event-flyers'
  AND (
    public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id::text = split_part(objects.name, '/', 1)
        AND (
          event_row.created_by = auth.uid()
          OR (
            public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
            AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
          )
        )
    )
  )
);

DROP POLICY IF EXISTS "Event flyer update by authorized managers" ON storage.objects;
CREATE POLICY "Event flyer update by authorized managers"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'event-flyers'
  AND (
    public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id::text = split_part(objects.name, '/', 1)
        AND (
          event_row.created_by = auth.uid()
          OR (
            public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
            AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
          )
        )
    )
  )
)
WITH CHECK (
  bucket_id = 'event-flyers'
  AND (
    public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id::text = split_part(objects.name, '/', 1)
        AND (
          event_row.created_by = auth.uid()
          OR (
            public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
            AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
          )
        )
    )
  )
);

DROP POLICY IF EXISTS "Event flyer delete by authorized managers" ON storage.objects;
CREATE POLICY "Event flyer delete by authorized managers"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'event-flyers'
  AND (
    public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id::text = split_part(objects.name, '/', 1)
        AND (
          event_row.created_by = auth.uid()
          OR (
            public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
            AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
          )
        )
    )
  )
);

COMMIT;
BEGIN;

UPDATE storage.buckets
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
WHERE id = 'app-banners';

DROP POLICY IF EXISTS "Banner managers upload media" ON storage.objects;
CREATE POLICY "Banner managers upload media" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'app-banners'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    OR public.has_role(auth.uid(), 'panitia'::public.app_role)
  )
);

DROP POLICY IF EXISTS "Banner owners update media" ON storage.objects;
CREATE POLICY "Banner managers update media" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'app-banners'
  AND (
    owner = auth.uid()
    OR public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  )
)
WITH CHECK (
  bucket_id = 'app-banners'
  AND (
    owner = auth.uid()
    OR public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  )
);

DROP POLICY IF EXISTS "Banner managers delete media" ON storage.objects;
CREATE POLICY "Banner managers delete media" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'app-banners'
  AND (
    owner = auth.uid()
    OR public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  )
);

COMMIT;

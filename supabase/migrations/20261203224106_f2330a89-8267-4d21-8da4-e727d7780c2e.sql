-- 1. Remove unbound INSERT policy on storage.objects for the documents bucket.
-- Existing policy "Authenticated users can upload documents" already binds uploads
-- to <auth.uid()>/... and temp/<auth.uid()>/... folder paths.
DROP POLICY IF EXISTS "Authenticated users can upload event documents" ON storage.objects;

-- 2. Scope event_categories SELECT access instead of USING (true).
CREATE OR REPLACE FUNCTION public.is_event_publicly_visible(_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.events
    WHERE id = _event_id
      AND deleted_at IS NULL
      AND status IN ('DISETUJUI', 'SELESAI')
  );
$$;

REVOKE ALL ON FUNCTION public.is_event_publicly_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_event_publicly_visible(uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Event categories are publicly readable" ON public.event_categories;

CREATE POLICY "Public can view categories of approved events"
ON public.event_categories
FOR SELECT
TO anon
USING (public.is_event_publicly_visible(event_id));

CREATE POLICY "Authenticated users can view accessible event categories"
ON public.event_categories
FOR SELECT
TO authenticated
USING (
  public.is_event_publicly_visible(event_id)
  OR EXISTS (
    SELECT 1
    FROM public.events event_row
    WHERE event_row.id = event_categories.event_id
  )
);;

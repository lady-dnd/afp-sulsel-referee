CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.is_event_publicly_visible(_event_id uuid)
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

REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION private.is_event_publicly_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_event_publicly_visible(uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Public can view categories of approved events" ON public.event_categories;
DROP POLICY IF EXISTS "Authenticated users can view accessible event categories" ON public.event_categories;

CREATE POLICY "Public can view categories of approved events"
ON public.event_categories
FOR SELECT
TO anon
USING (private.is_event_publicly_visible(event_id));

CREATE POLICY "Authenticated users can view accessible event categories"
ON public.event_categories
FOR SELECT
TO authenticated
USING (
  private.is_event_publicly_visible(event_id)
  OR EXISTS (
    SELECT 1
    FROM public.events event_row
    WHERE event_row.id = event_categories.event_id
  )
);

DROP FUNCTION IF EXISTS public.is_event_publicly_visible(uuid);;

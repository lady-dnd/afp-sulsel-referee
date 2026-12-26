-- Restrict direct SELECT on public.events to authorized authenticated users
DROP POLICY IF EXISTS "Everyone can view events" ON public.events;

REVOKE SELECT ON public.events FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT ALL ON public.events TO service_role;

CREATE POLICY "Authorized users can view events"
ON public.events
FOR SELECT
TO authenticated
USING (
  public.has_any_app_role((SELECT auth.uid()))
  OR created_by = (SELECT auth.uid())
);

-- Provide a safe, non-sensitive public calendar RPC for unauthenticated homepage visitors
CREATE OR REPLACE FUNCTION public.get_public_events()
RETURNS TABLE(
  id uuid,
  name text,
  date date,
  start_date date,
  end_date date,
  location text,
  category text,
  status text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    e.id,
    e.name,
    e.date,
    e.start_date,
    e.end_date,
    e.location,
    e.category,
    e.status,
    e.kabupaten_kota_id,
    kk.name AS kabupaten_kota_name
  FROM public.events e
  LEFT JOIN public.kabupaten_kota kk
    ON kk.id = e.kabupaten_kota_id
  WHERE e.deleted_at IS NULL
    AND e.status IN ('DIAJUKAN', 'DISETUJUI', 'SELESAI')
  ORDER BY COALESCE(e.start_date, e.date) ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_events() TO anon, authenticated, service_role;
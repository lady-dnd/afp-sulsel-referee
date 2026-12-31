CREATE FUNCTION public.can_read_assigned_event(_event_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.event_assignments a
    WHERE a.event_id = _event_id
      AND a.referee_id = auth.uid()
      AND a.deleted_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_assigned_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_assigned_event(uuid) TO authenticated, service_role;

DROP POLICY "Everyone can view events" ON public.events;
CREATE POLICY "Related users can view events"
ON public.events FOR SELECT TO authenticated
USING (
  deleted_at IS NULL AND (
    created_by = auth.uid()
    OR organizer_user_id = auth.uid()
    OR public.is_admin_provinsi(auth.uid())
    OR (
      public.is_admin_kab_kota(auth.uid())
      AND kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
    )
    OR public.can_read_assigned_event(id)
  )
);
REVOKE SELECT ON public.events FROM anon;
GRANT SELECT ON public.events TO authenticated;

CREATE FUNCTION public.get_public_events()
RETURNS TABLE (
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
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.id, e.name, e.date, e.start_date, e.end_date,
         e.location, e.category, e.status, e.kabupaten_kota_id, k.name::text
  FROM public.events e
  LEFT JOIN public.kabupaten_kota k ON k.id = e.kabupaten_kota_id
  WHERE e.deleted_at IS NULL
    AND e.status IN ('DIAJUKAN', 'DISETUJUI', 'SELESAI')
  ORDER BY COALESCE(e.start_date, e.date), e.id;
$$;
REVOKE ALL ON FUNCTION public.get_public_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_events() TO anon, authenticated, service_role;;

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS flyer_path text,
  ADD COLUMN IF NOT EXISTS public_description text;

ALTER TABLE public.app_banners
  ADD COLUMN IF NOT EXISTS event_id uuid REFERENCES public.events(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_app_banners_event_id
  ON public.app_banners(event_id);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'event-flyers',
  'event-flyers',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']::text[];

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
      FROM public.events event_row
      WHERE event_row.id::text = split_part(name, '/', 1)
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
      FROM public.events event_row
      WHERE event_row.id::text = split_part(name, '/', 1)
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
      FROM public.events event_row
      WHERE event_row.id::text = split_part(name, '/', 1)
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
      FROM public.events event_row
      WHERE event_row.id::text = split_part(name, '/', 1)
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

DROP FUNCTION IF EXISTS public.get_public_events();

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
  kabupaten_kota_name text,
  flyer_path text,
  has_flyer boolean,
  registration_open_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    event_row.id,
    event_row.name,
    event_row.date,
    event_row.start_date,
    event_row.end_date,
    event_row.location,
    event_row.category,
    event_row.status,
    event_row.kabupaten_kota_id,
    region.name AS kabupaten_kota_name,
    event_row.flyer_path,
    COALESCE(event_row.flyer_path IS NOT NULL AND btrim(event_row.flyer_path) <> '', false),
    (
      SELECT count(*)::integer
      FROM public.event_categories category_row
      WHERE category_row.event_id = event_row.id
        AND category_row.is_active = true
        AND (category_row.registration_deadline IS NULL OR category_row.registration_deadline >= now())
        AND (
          SELECT count(*)
          FROM public.event_teams team_row
          WHERE team_row.event_id = event_row.id
            AND team_row.category_id = category_row.id
            AND team_row.status <> 'REJECTED'::public.event_team_status
        ) < category_row.max_teams
    )
  FROM public.events event_row
  LEFT JOIN public.kabupaten_kota region
    ON region.id = event_row.kabupaten_kota_id
  WHERE event_row.deleted_at IS NULL
    AND event_row.status IN ('DIAJUKAN', 'DISETUJUI', 'SELESAI')
  ORDER BY COALESCE(event_row.start_date, event_row.date) ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_events() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_event_detail(p_event_id uuid)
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
  kabupaten_kota_name text,
  flyer_path text,
  public_description text,
  categories jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    event_row.id,
    event_row.name,
    event_row.date,
    event_row.start_date,
    event_row.end_date,
    event_row.location,
    event_row.category,
    event_row.status,
    event_row.kabupaten_kota_id,
    region.name,
    event_row.flyer_path,
    left(COALESCE(event_row.public_description, ''), 2000),
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', category_row.id,
            'name', category_row.name,
            'gender', category_row.gender,
            'max_teams', category_row.max_teams,
            'registration_fee', category_row.registration_fee,
            'registration_deadline', category_row.registration_deadline,
            'is_active', category_row.is_active,
            'registered_teams_count', (
              SELECT count(*)::integer
              FROM public.event_teams team_row
              WHERE team_row.event_id = event_row.id
                AND team_row.category_id = category_row.id
                AND team_row.status <> 'REJECTED'::public.event_team_status
            )
          )
          ORDER BY category_row.name
        )
        FROM public.event_categories category_row
        WHERE category_row.event_id = event_row.id
          AND category_row.is_active = true
      ),
      '[]'::jsonb
    )
  FROM public.events event_row
  LEFT JOIN public.kabupaten_kota region ON region.id = event_row.kabupaten_kota_id
  WHERE event_row.id = p_event_id
    AND event_row.deleted_at IS NULL
    AND event_row.status IN ('DIAJUKAN', 'DISETUJUI', 'SELESAI');
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_event_detail(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_event_detail(uuid) TO anon, authenticated, service_role;

COMMIT;

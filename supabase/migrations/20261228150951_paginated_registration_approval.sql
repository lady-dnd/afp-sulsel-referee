BEGIN;

CREATE INDEX IF NOT EXISTS idx_profiles_pending_registration
  ON public.profiles (registration_status, created_at ASC)
  WHERE registration_status = 'pending';

CREATE INDEX IF NOT EXISTS idx_profiles_pending_region
  ON public.profiles (kabupaten_kota_id, created_at ASC)
  WHERE registration_status = 'pending';

CREATE OR REPLACE FUNCTION public.get_pending_registrations_count(
  _search text DEFAULT NULL,
  _role text DEFAULT NULL
)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::bigint
  FROM public.profiles AS p
  WHERE p.registration_status = 'pending'
    AND (_role IS NULL OR _role = 'all' OR p.requested_role = _role)
    AND (
      _search IS NULL
      OR btrim(_search) = ''
      OR p.full_name ILIKE '%' || btrim(_search) || '%'
      OR coalesce(p.email, '') ILIKE '%' || btrim(_search) || '%'
    )
    AND (
      public.is_admin_provinsi(auth.uid())
      OR (
        public.has_role(auth.uid(), 'admin_kab_kota')
        AND p.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.get_pending_registrations_page(
  _search text DEFAULT NULL,
  _role text DEFAULT NULL,
  _limit integer DEFAULT 10,
  _offset integer DEFAULT 0
)
RETURNS TABLE(
  id uuid,
  full_name text,
  email text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  requested_role text,
  registration_status text,
  is_profile_complete boolean,
  birth_date date,
  occupation text,
  created_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.full_name,
    p.email,
    p.kabupaten_kota_id,
    kk.name,
    p.requested_role,
    p.registration_status,
    p.is_profile_complete,
    p.birth_date,
    p.occupation,
    p.created_at
  FROM public.profiles AS p
  LEFT JOIN public.kabupaten_kota AS kk ON kk.id = p.kabupaten_kota_id
  WHERE p.registration_status = 'pending'
    AND (_role IS NULL OR _role = 'all' OR p.requested_role = _role)
    AND (
      _search IS NULL
      OR btrim(_search) = ''
      OR p.full_name ILIKE '%' || btrim(_search) || '%'
      OR coalesce(p.email, '') ILIKE '%' || btrim(_search) || '%'
    )
    AND (
      public.is_admin_provinsi(auth.uid())
      OR (
        public.has_role(auth.uid(), 'admin_kab_kota')
        AND p.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
      )
    )
  ORDER BY p.created_at ASC
  LIMIT greatest(1, least(coalesce(_limit, 10), 50))
  OFFSET greatest(coalesce(_offset, 0), 0);
$$;

REVOKE ALL ON FUNCTION public.get_pending_registrations_count(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_pending_registrations_page(text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_registrations_count(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_pending_registrations_page(text, text, integer, integer) TO authenticated, service_role;

COMMIT;

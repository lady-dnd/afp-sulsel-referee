BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.referee_cards') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL THEN
    RAISE EXCEPTION 'Referee regional isolation requires profiles, referee_cards, user_roles, and kabupaten_kota';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_same_region(_user_id uuid, _kabupaten_kota_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE (id = _user_id AND kabupaten_kota_id = _kabupaten_kota_id)
       OR (id = _kabupaten_kota_id AND kabupaten_kota_id = _user_id)
  );
$$;

DROP FUNCTION IF EXISTS public.get_referees(text, boolean, uuid, text);
DROP FUNCTION IF EXISTS public.get_referees(text, boolean, uuid, text, integer, integer);
DROP FUNCTION IF EXISTS public.count_referees(text, boolean, uuid, text);

CREATE OR REPLACE FUNCTION public.get_referees(

  _license_level text DEFAULT NULL,
  _is_active boolean DEFAULT NULL,
  _kabupaten_kota_id uuid DEFAULT NULL,
  _search text DEFAULT NULL,
  _limit integer DEFAULT 100,
  _offset integer DEFAULT 0
)
RETURNS TABLE(
  id uuid,
  full_name text,
  birth_date date,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  license_level text,
  license_expiry date,
  profile_photo_url text,
  is_active boolean,
  is_profile_complete boolean,
  afk_origin text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_is_admin_provinsi boolean;
  v_is_admin_kab_kota boolean;
  v_effective_region uuid;
BEGIN
  v_is_admin_provinsi := COALESCE(public.is_admin_provinsi(v_actor_id), false);
  v_is_admin_kab_kota := v_actor_id IS NOT NULL
    AND public.has_role(v_actor_id, 'admin_kab_kota'::public.app_role);

  IF v_is_admin_kab_kota AND NOT v_is_admin_provinsi THEN
    v_effective_region := public.get_user_kabupaten_kota(v_actor_id);
    IF v_effective_region IS NULL
      OR (_kabupaten_kota_id IS NOT NULL AND _kabupaten_kota_id <> v_effective_region) THEN
      RETURN;
    END IF;
  ELSIF v_is_admin_provinsi THEN
    v_effective_region := _kabupaten_kota_id;
  ELSE
    v_effective_region := _kabupaten_kota_id;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.full_name::text,
    p.birth_date,
    p.kabupaten_kota_id,
    kk.name::text,
    p.license_level::text,
    p.license_expiry,
    p.profile_photo_url,
    p.is_active,
    p.is_profile_complete,
    p.afk_origin::text,
    p.created_at
  FROM public.profiles p
  INNER JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'wasit'::public.app_role
  LEFT JOIN public.kabupaten_kota kk ON kk.id = p.kabupaten_kota_id
  WHERE p.deleted_at IS NULL
    AND (v_is_admin_provinsi OR v_is_admin_kab_kota OR p.is_active IS TRUE)
    AND (v_effective_region IS NULL OR p.kabupaten_kota_id = v_effective_region)
    AND (_license_level IS NULL OR p.license_level::text = _license_level)
    AND (_is_active IS NULL OR p.is_active = _is_active)
    AND (
      _search IS NULL
      OR p.full_name ILIKE '%' || _search || '%'
      OR p.license_level::text ILIKE '%' || _search || '%'
      OR p.afk_origin ILIKE '%' || _search || '%'
    )
  ORDER BY p.full_name
  LIMIT GREATEST(0, LEAST(COALESCE(_limit, 100), 500))
  OFFSET GREATEST(0, COALESCE(_offset, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.count_referees(
  _license_level text DEFAULT NULL,
  _is_active boolean DEFAULT NULL,
  _kabupaten_kota_id uuid DEFAULT NULL,
  _search text DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_is_admin_provinsi boolean;
  v_is_admin_kab_kota boolean;
  v_effective_region uuid;
  v_count bigint;
BEGIN
  v_is_admin_provinsi := COALESCE(public.is_admin_provinsi(v_actor_id), false);
  v_is_admin_kab_kota := v_actor_id IS NOT NULL
    AND public.has_role(v_actor_id, 'admin_kab_kota'::public.app_role);

  IF v_is_admin_kab_kota AND NOT v_is_admin_provinsi THEN
    v_effective_region := public.get_user_kabupaten_kota(v_actor_id);
    IF v_effective_region IS NULL
      OR (_kabupaten_kota_id IS NOT NULL AND _kabupaten_kota_id <> v_effective_region) THEN
      RETURN 0;
    END IF;
  ELSIF v_is_admin_provinsi THEN
    v_effective_region := _kabupaten_kota_id;
  ELSE
    v_effective_region := _kabupaten_kota_id;
  END IF;

  SELECT count(*)
  INTO v_count
  FROM public.profiles p
  INNER JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'wasit'::public.app_role
  WHERE p.deleted_at IS NULL
    AND (v_is_admin_provinsi OR v_is_admin_kab_kota OR p.is_active IS TRUE)
    AND (v_effective_region IS NULL OR p.kabupaten_kota_id = v_effective_region)
    AND (_license_level IS NULL OR p.license_level::text = _license_level)
    AND (_is_active IS NULL OR p.is_active = _is_active)
    AND (
      _search IS NULL
      OR p.full_name ILIKE '%' || _search || '%'
      OR p.license_level::text ILIKE '%' || _search || '%'
      OR p.afk_origin ILIKE '%' || _search || '%'
    );

  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_referees(text, boolean, uuid, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_referees(text, boolean, uuid, text, integer, integer) TO anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.count_referees(text, boolean, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.count_referees(text, boolean, uuid, text) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can view referee profiles" ON public.profiles;

DROP POLICY IF EXISTS "Admin provinsi can view all profiles" ON public.profiles;
CREATE POLICY "Admin provinsi can view all profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING (public.is_admin_provinsi(auth.uid()));

DROP POLICY IF EXISTS "Admin provinsi can update all profiles" ON public.profiles;
CREATE POLICY "Admin provinsi can update all profiles"
  ON public.profiles FOR UPDATE TO authenticated
  USING (public.is_admin_provinsi(auth.uid()))
  WITH CHECK (public.is_admin_provinsi(auth.uid()));

DROP POLICY IF EXISTS "Admin kab_kota can view profiles in their region" ON public.profiles;
CREATE POLICY "Admin kab_kota can view profiles in their region"
  ON public.profiles FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
  );

DROP POLICY IF EXISTS "Admin kab_kota can update profiles in their region" ON public.profiles;
CREATE POLICY "Admin kab_kota can update profiles in their region"
  ON public.profiles FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
  );

DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND (
      NOT public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
      OR public.is_admin_provinsi(auth.uid())
      OR kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
    )
  );

DROP POLICY IF EXISTS "Admins can view all cards" ON public.referee_cards;
DROP POLICY IF EXISTS "Admins can manage all cards" ON public.referee_cards;

DROP POLICY IF EXISTS "Admin provinsi can view all cards" ON public.referee_cards;
CREATE POLICY "Admin provinsi can view all cards"
  ON public.referee_cards FOR SELECT TO authenticated
  USING (public.is_admin_provinsi(auth.uid()));

DROP POLICY IF EXISTS "Admin provinsi can manage all cards" ON public.referee_cards;
CREATE POLICY "Admin provinsi can manage all cards"
  ON public.referee_cards FOR ALL TO authenticated
  USING (public.is_admin_provinsi(auth.uid()))
  WITH CHECK (public.is_admin_provinsi(auth.uid()));

DROP POLICY IF EXISTS "Admin kab_kota can view cards in their region" ON public.referee_cards;
CREATE POLICY "Admin kab_kota can view cards in their region"
  ON public.referee_cards FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = referee_cards.referee_id
        AND p.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
    )
  );

DROP POLICY IF EXISTS "Admin kab_kota can manage cards in their region" ON public.referee_cards;
CREATE POLICY "Admin kab_kota can manage cards in their region"
  ON public.referee_cards FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = referee_cards.referee_id
        AND p.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = referee_cards.referee_id
        AND p.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
    )
  );

DROP POLICY IF EXISTS "Referees can view their own card" ON public.referee_cards;
CREATE POLICY "Referees can view their own card"
  ON public.referee_cards FOR SELECT TO authenticated
  USING (auth.uid() = referee_id);

COMMIT;
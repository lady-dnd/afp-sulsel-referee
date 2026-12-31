BEGIN;

CREATE TABLE IF NOT EXISTS public.app_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  summary text,
  category text NOT NULL CHECK (category IN ('flyer_turnamen','course_cpd','sponsorship','official','general')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','active','paused','ended','archived')),
  approval_status text NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft','pending','approved','rejected','archived')),
  placements text[] NOT NULL DEFAULT '{}'::text[],
  desktop_image_path text,
  mobile_image_path text,
  cta_label text,
  cta_url text,
  target_all boolean NOT NULL DEFAULT true,
  target_roles text[] NOT NULL DEFAULT '{}'::text[],
  target_regions uuid[] NOT NULL DEFAULT '{}'::uuid[],
  start_at timestamptz,
  end_at timestamptz,
  priority integer NOT NULL DEFAULT 100,
  is_popup boolean NOT NULL DEFAULT false,
  popup_frequency_hours integer NOT NULL DEFAULT 24,
  is_sponsor boolean NOT NULL DEFAULT false,
  sponsor_label text,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  impressions bigint NOT NULL DEFAULT 0,
  clicks bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_banners_active_schedule ON public.app_banners (status, approval_status, start_at, end_at, priority DESC);
CREATE INDEX IF NOT EXISTS idx_app_banners_owner ON public.app_banners(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_banners_pending ON public.app_banners(approval_status, created_at DESC);

ALTER TABLE public.app_banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "App banner admins manage own or scoped rows" ON public.app_banners;
CREATE POLICY "App banner admins manage own or scoped rows" ON public.app_banners FOR ALL TO authenticated
USING (
  owner_id = auth.uid()
  OR public.is_admin_provinsi(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1 FROM public.profiles owner_profile
      WHERE owner_profile.id = owner_id
        AND public.is_same_region(owner_profile.kabupaten_kota_id, auth.uid())
    )
  )
)
WITH CHECK (
  owner_id = auth.uid()
  OR public.is_admin_provinsi(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('app-banners', 'app-banners', false, 10485760, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Banner managers upload media" ON storage.objects;
CREATE POLICY "Banner managers upload media" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'app-banners'
  AND (
    public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    OR public.has_role(auth.uid(), 'panitia'::public.app_role)
  )
);

DROP POLICY IF EXISTS "Banner managers read media" ON storage.objects;
CREATE POLICY "Banner managers read media" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'app-banners'
  AND (
    public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    OR owner = auth.uid()
  )
);

CREATE OR REPLACE FUNCTION public.list_admin_banners()
RETURNS SETOF public.app_banners
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.*
  FROM public.app_banners b
  WHERE public.is_admin_provinsi(auth.uid())
     OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
     OR (
       public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
       AND EXISTS (
         SELECT 1 FROM public.profiles owner_profile
         WHERE owner_profile.id = b.owner_id
           AND public.is_same_region(owner_profile.kabupaten_kota_id, auth.uid())
       )
     )
     OR b.owner_id = auth.uid()
  ORDER BY b.priority DESC, b.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.list_admin_banners() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_admin_banners() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_active_banners(p_placement text, p_region_id uuid DEFAULT NULL, p_role text DEFAULT NULL)
RETURNS TABLE (
  id uuid, title text, summary text, category text, desktop_image_path text,
  mobile_image_path text, cta_label text, cta_url text, is_sponsor boolean,
  sponsor_label text, is_popup boolean, popup_frequency_hours integer, priority integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id, b.title, b.summary, b.category, b.desktop_image_path,
         b.mobile_image_path, b.cta_label, b.cta_url, b.is_sponsor,
         b.sponsor_label, b.is_popup, b.popup_frequency_hours, b.priority
  FROM public.app_banners b
  WHERE b.approval_status = 'approved'
    AND b.status IN ('active', 'scheduled')
    AND p_placement = ANY(b.placements)
    AND (b.start_at IS NULL OR b.start_at <= now())
    AND (b.end_at IS NULL OR b.end_at >= now())
    AND (
      b.target_all
      OR (
        (cardinality(b.target_roles) = 0 OR (p_role IS NOT NULL AND p_role = ANY(b.target_roles)))
        AND (cardinality(b.target_regions) = 0 OR (p_region_id IS NOT NULL AND p_region_id = ANY(b.target_regions)))
      )
    )
  ORDER BY b.priority DESC, b.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_active_banners(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_banners(text, uuid, text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.submit_banner_for_review(p_banner_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  UPDATE public.app_banners
  SET approval_status = 'pending', status = 'scheduled', updated_at = now()
  WHERE id = p_banner_id AND owner_id = v_actor
    AND approval_status IN ('draft','rejected');
  IF NOT FOUND THEN RAISE EXCEPTION 'BANNER_NOT_SUBMITTABLE'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_banner_for_review(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_banner_for_review(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.review_banner(p_banner_id uuid, p_decision text, p_notes text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF p_decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'INVALID_BANNER_DECISION'; END IF;
  IF NOT (public.is_admin_provinsi(v_actor) OR public.has_role(v_actor, 'super_admin'::public.app_role)) THEN
    RAISE EXCEPTION 'FORBIDDEN_BANNER_REVIEW';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_banners WHERE id = p_banner_id) THEN RAISE EXCEPTION 'BANNER_NOT_FOUND'; END IF;
  UPDATE public.app_banners
  SET approval_status = p_decision,
      status = CASE WHEN p_decision = 'approved' THEN 'scheduled' ELSE 'paused' END,
      reviewed_by = v_actor,
      reviewed_at = now(),
      review_notes = NULLIF(btrim(coalesce(p_notes,'')), ''),
      updated_at = now()
  WHERE id = p_banner_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.review_banner(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_banner(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_banner_metric(p_banner_id uuid, p_metric text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_metric = 'impression' THEN
    UPDATE public.app_banners SET impressions = impressions + 1, updated_at = now()
    WHERE id = p_banner_id AND approval_status = 'approved';
  ELSIF p_metric = 'click' THEN
    UPDATE public.app_banners SET clicks = clicks + 1, updated_at = now()
    WHERE id = p_banner_id AND approval_status = 'approved';
  ELSE
    RAISE EXCEPTION 'INVALID_BANNER_METRIC';
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.record_banner_metric(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_banner_metric(uuid, text) TO anon, authenticated, service_role;

COMMIT;;

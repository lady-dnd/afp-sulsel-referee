BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public.app_banner_internal_writes (
  backend_pid integer NOT NULL,
  transaction_id xid8 NOT NULL,
  actor_id uuid NOT NULL,
  banner_id uuid NOT NULL REFERENCES public.app_banners(id) ON DELETE CASCADE,
  operation text NOT NULL CHECK (operation IN ('metric', 'submit_review')),
  PRIMARY KEY (backend_pid, transaction_id, actor_id, banner_id, operation)
);
ALTER TABLE public.app_banner_internal_writes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_banner_internal_writes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.banner_audience_matches(
  p_target_all boolean,
  p_target_roles text[],
  p_target_regions uuid[],
  p_region_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    p_target_all OR (
      (
        COALESCE(cardinality(p_target_roles), 0) = 0
        OR (
          auth.uid() IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = auth.uid()
              AND ur.role::text = ANY(p_target_roles)
          )
        )
      )
      AND (
        COALESCE(cardinality(p_target_regions), 0) = 0
        OR COALESCE(
          (SELECT p.kabupaten_kota_id FROM public.profiles p WHERE p.id = auth.uid()),
          CASE WHEN auth.uid() IS NULL THEN p_region_id END
        ) = ANY(p_target_regions)
      )
    ),
    false
  );
$$;
REVOKE ALL ON FUNCTION public.banner_audience_matches(boolean, text[], uuid[], uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_read_banner_media(p_object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_banner_id uuid;
BEGIN
  IF p_object_name !~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/(desktop|mobile)\.(jpg|jpeg|png|webp)$' THEN
    RETURN false;
  END IF;

  BEGIN
    v_banner_id := split_part(p_object_name, '/', 2)::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN false;
  END;

  RETURN EXISTS (
    SELECT 1
    FROM public.app_banners b
    WHERE b.id = v_banner_id
      AND (
        (
          auth.uid() IS NOT NULL
          AND (
            b.owner_id = auth.uid()
            OR public.is_admin_provinsi(auth.uid())
            OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
            OR (
              public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
              AND (SELECT owner_profile.kabupaten_kota_id FROM public.profiles owner_profile WHERE owner_profile.id = b.owner_id)
                = (SELECT actor_profile.kabupaten_kota_id FROM public.profiles actor_profile WHERE actor_profile.id = auth.uid())
            )
          )
        )
        OR (
          b.approval_status = 'approved'
          AND b.status IN ('active', 'scheduled')
          AND (b.start_at IS NULL OR b.start_at <= now())
          AND (b.end_at IS NULL OR b.end_at >= now())
          AND (
            public.banner_audience_matches(b.target_all, b.target_roles, b.target_regions, NULL)
            OR (auth.uid() IS NULL AND COALESCE(cardinality(b.target_roles), 0) = 0)
          )
        )
      )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.can_read_banner_media(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_banner_media(text) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Banner managers read media" ON storage.objects;
CREATE POLICY "Banner audiences and managers read media"
ON storage.objects FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'app-banners'
  AND public.can_read_banner_media(name)
);

DROP POLICY IF EXISTS "Banner owners update media" ON storage.objects;
CREATE POLICY "Banner owners update media"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'app-banners' AND owner = auth.uid())
WITH CHECK (bucket_id = 'app-banners' AND owner = auth.uid());

CREATE OR REPLACE FUNCTION public.enforce_app_banner_write_boundaries()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_can_review boolean;
  v_content_changed boolean;
  v_metric_write boolean := false;
  v_review_write boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'BANNER_AUTHENTICATION_REQUIRED';
  END IF;

  IF TG_OP = 'UPDATE' AND ROW(NEW.impressions, NEW.clicks, NEW.dismissals)
    IS DISTINCT FROM ROW(OLD.impressions, OLD.clicks, OLD.dismissals) THEN
    DELETE FROM public.app_banner_internal_writes
    WHERE backend_pid = pg_backend_pid()
      AND transaction_id = pg_current_xact_id()
      AND actor_id = v_actor
      AND banner_id = OLD.id
      AND operation = 'metric';
    v_metric_write := FOUND;
  END IF;

  IF TG_OP = 'UPDATE' AND ROW(NEW.status, NEW.approval_status, NEW.reviewed_by, NEW.reviewed_at, NEW.review_notes)
    IS DISTINCT FROM ROW(OLD.status, OLD.approval_status, OLD.reviewed_by, OLD.reviewed_at, OLD.review_notes) THEN
    DELETE FROM public.app_banner_internal_writes
    WHERE backend_pid = pg_backend_pid()
      AND transaction_id = pg_current_xact_id()
      AND actor_id = v_actor
      AND banner_id = OLD.id
      AND operation = 'submit_review';
    v_review_write := FOUND;
  END IF;

  v_can_review := public.is_admin_provinsi(v_actor)
    OR public.has_role(v_actor, 'super_admin'::public.app_role);

  IF (TG_OP = 'INSERT' OR NEW.target_roles IS DISTINCT FROM OLD.target_roles)
    AND NEW.target_roles IS NOT NULL AND NOT (NEW.target_roles <@ ARRAY[
    'super_admin', 'admin_provinsi', 'admin_kab_kota', 'panitia', 'wasit',
    'evaluator', 'manajer_klub', 'official_sekolah', 'pelatih', 'pemantau', 'pemain'
  ]::text[]) THEN
    RAISE EXCEPTION 'INVALID_BANNER_TARGET_ROLE';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.placements IS DISTINCT FROM OLD.placements)
    AND (cardinality(NEW.placements) = 0 OR NOT (NEW.placements <@ ARRAY['home', 'dashboard', 'events', 'learning']::text[])) THEN
    RAISE EXCEPTION 'INVALID_BANNER_PLACEMENT';
  END IF;

  IF (TG_OP = 'INSERT' OR NEW.cta_label IS DISTINCT FROM OLD.cta_label OR NEW.cta_url IS DISTINCT FROM OLD.cta_url)
    AND (NEW.cta_label IS NULL) <> (NEW.cta_url IS NULL) THEN
    RAISE EXCEPTION 'BANNER_CTA_LABEL_AND_URL_REQUIRED_TOGETHER';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.cta_url IS DISTINCT FROM OLD.cta_url) AND NEW.cta_url IS NOT NULL AND NOT (
    NEW.cta_url ~* '^https://[a-z0-9.-]+(:[0-9]+)?([/?#][^[:space:]]*)?$'
    OR (left(NEW.cta_url, 1) = '/' AND left(NEW.cta_url, 2) <> '//')
  ) THEN
    RAISE EXCEPTION 'BANNER_CTA_URL_MUST_BE_HTTPS_OR_INTERNAL';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.start_at IS DISTINCT FROM OLD.start_at OR NEW.end_at IS DISTINCT FROM OLD.end_at)
    AND NEW.start_at IS NOT NULL AND NEW.end_at IS NOT NULL AND NEW.end_at <= NEW.start_at THEN
    RAISE EXCEPTION 'BANNER_END_MUST_FOLLOW_START';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.priority IS DISTINCT FROM OLD.priority OR NEW.popup_frequency_hours IS DISTINCT FROM OLD.popup_frequency_hours)
    AND (NEW.priority < 0 OR NEW.popup_frequency_hours < 1) THEN
    RAISE EXCEPTION 'INVALID_BANNER_PRIORITY_OR_POPUP_FREQUENCY';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.category IS DISTINCT FROM OLD.category OR NEW.sponsor_label IS DISTINCT FROM OLD.sponsor_label)
    AND NEW.category = 'sponsorship' AND NULLIF(btrim(NEW.sponsor_label), '') IS NULL THEN
    RAISE EXCEPTION 'BANNER_SPONSOR_NAME_REQUIRED';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.is_sponsor IS DISTINCT FROM OLD.is_sponsor OR NEW.category IS DISTINCT FROM OLD.category)
    AND NEW.is_sponsor IS DISTINCT FROM (NEW.category = 'sponsorship') THEN
    RAISE EXCEPTION 'BANNER_SPONSOR_CATEGORY_MISMATCH';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.title IS DISTINCT FROM OLD.title OR NEW.summary IS DISTINCT FROM OLD.summary)
    AND (NULLIF(btrim(NEW.title), '') IS NULL OR length(NEW.title) > 120 OR length(COALESCE(NEW.summary, '')) > 500) THEN
    RAISE EXCEPTION 'BANNER_TEXT_TOO_LONG';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.cta_label IS DISTINCT FROM OLD.cta_label)
    AND length(COALESCE(NEW.cta_label, '')) > 40 THEN
    RAISE EXCEPTION 'BANNER_CTA_LABEL_TOO_LONG';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.sponsor_label IS DISTINCT FROM OLD.sponsor_label)
    AND length(COALESCE(NEW.sponsor_label, '')) > 100 THEN
    RAISE EXCEPTION 'BANNER_SPONSOR_LABEL_TOO_LONG';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'BANNER_OWNER_MUST_BE_CALLER';
    END IF;
    IF NEW.status <> 'draft' OR NEW.approval_status <> 'draft'
      OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.review_notes IS NOT NULL
      OR NEW.impressions <> 0 OR NEW.clicks <> 0 OR NEW.dismissals <> 0 THEN
      RAISE EXCEPTION 'BANNER_INITIAL_STATE_REQUIRED';
    END IF;
    IF (NEW.desktop_image_path IS NOT NULL AND NEW.desktop_image_path NOT LIKE v_actor::text || '/' || NEW.id::text || '/%')
      OR (NEW.mobile_image_path IS NOT NULL AND NEW.mobile_image_path NOT LIKE v_actor::text || '/' || NEW.id::text || '/%') THEN
      RAISE EXCEPTION 'BANNER_MEDIA_PATH_MUST_MATCH_OWNER_AND_ID';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'BANNER_IDENTITY_IS_IMMUTABLE';
  END IF;
  IF NOT v_metric_write AND (
    NEW.impressions IS DISTINCT FROM OLD.impressions
    OR NEW.clicks IS DISTINCT FROM OLD.clicks
    OR NEW.dismissals IS DISTINCT FROM OLD.dismissals
  ) THEN
    RAISE EXCEPTION 'BANNER_METRICS_ARE_SERVER_MANAGED';
  END IF;
  IF NEW.desktop_image_path IS DISTINCT FROM OLD.desktop_image_path
    AND NEW.desktop_image_path IS NOT NULL
    AND NEW.desktop_image_path NOT LIKE v_actor::text || '/' || NEW.id::text || '/%' THEN
    RAISE EXCEPTION 'BANNER_MEDIA_PATH_MUST_MATCH_OWNER_AND_ID';
  END IF;
  IF NEW.mobile_image_path IS DISTINCT FROM OLD.mobile_image_path
    AND NEW.mobile_image_path IS NOT NULL
    AND NEW.mobile_image_path NOT LIKE v_actor::text || '/' || NEW.id::text || '/%' THEN
    RAISE EXCEPTION 'BANNER_MEDIA_PATH_MUST_MATCH_OWNER_AND_ID';
  END IF;

  v_content_changed := ROW(
    NEW.title, NEW.summary, NEW.category, NEW.placements,
    NEW.desktop_image_path, NEW.mobile_image_path, NEW.cta_label, NEW.cta_url,
    NEW.target_all, NEW.target_roles, NEW.target_regions, NEW.start_at, NEW.end_at,
    NEW.priority, NEW.is_popup, NEW.popup_frequency_hours, NEW.is_sponsor, NEW.sponsor_label
  ) IS DISTINCT FROM ROW(
    OLD.title, OLD.summary, OLD.category, OLD.placements,
    OLD.desktop_image_path, OLD.mobile_image_path, OLD.cta_label, OLD.cta_url,
    OLD.target_all, OLD.target_roles, OLD.target_regions, OLD.start_at, OLD.end_at,
    OLD.priority, OLD.is_popup, OLD.popup_frequency_hours, OLD.is_sponsor, OLD.sponsor_label
  );

  IF v_actor <> OLD.owner_id AND NOT v_can_review
    AND NOT (v_metric_write AND NOT v_content_changed) THEN
    RAISE EXCEPTION 'FORBIDDEN_BANNER_UPDATE';
  END IF;

  IF NOT v_can_review AND NOT v_review_write THEN
    NEW.status := OLD.status;
    NEW.approval_status := OLD.approval_status;
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.review_notes := OLD.review_notes;
  END IF;

  IF v_content_changed AND OLD.approval_status = 'approved' THEN
    NEW.status := 'scheduled';
    NEW.approval_status := 'pending';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.review_notes := NULL;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_app_banner_write_boundaries() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_app_banner_write_boundaries ON public.app_banners;
CREATE TRIGGER enforce_app_banner_write_boundaries
BEFORE INSERT OR UPDATE ON public.app_banners
FOR EACH ROW EXECUTE FUNCTION public.enforce_app_banner_write_boundaries();

DROP FUNCTION IF EXISTS public.get_active_banners(text, uuid, text);

CREATE OR REPLACE FUNCTION public.get_active_banners(p_placement text, p_region_id uuid DEFAULT NULL, p_role text DEFAULT NULL)
RETURNS TABLE (
  id uuid, title text, summary text, category text, desktop_image_path text,
  mobile_image_path text, cta_label text, cta_url text, is_sponsor boolean,
  sponsor_label text, is_popup boolean, popup_frequency_hours integer, priority integer,
  target_all boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id, b.title, b.summary, b.category, b.desktop_image_path,
         b.mobile_image_path, b.cta_label, b.cta_url, b.is_sponsor,
         b.sponsor_label, b.is_popup, b.popup_frequency_hours, b.priority, b.target_all
  FROM public.app_banners b
  WHERE b.approval_status = 'approved'
    AND b.status IN ('active', 'scheduled')
    AND p_placement = ANY(b.placements)
    AND (b.start_at IS NULL OR b.start_at <= now())
    AND (b.end_at IS NULL OR b.end_at >= now())
    AND public.banner_audience_matches(b.target_all, b.target_roles, b.target_regions, p_region_id)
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
  INSERT INTO public.app_banner_internal_writes (backend_pid, transaction_id, actor_id, banner_id, operation)
  VALUES (pg_backend_pid(), pg_current_xact_id(), v_actor, p_banner_id, 'submit_review');
  UPDATE public.app_banners
  SET approval_status = 'pending', status = 'scheduled', reviewed_by = NULL,
      reviewed_at = NULL, review_notes = NULL, updated_at = now()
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
DECLARE
  v_actor uuid := auth.uid();
  v_approval_status text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF p_decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'INVALID_BANNER_DECISION'; END IF;
  IF length(COALESCE(p_notes, '')) > 1000 THEN RAISE EXCEPTION 'BANNER_REVIEW_NOTE_TOO_LONG'; END IF;
  IF NOT (public.is_admin_provinsi(v_actor) OR public.has_role(v_actor, 'super_admin'::public.app_role)) THEN
    RAISE EXCEPTION 'FORBIDDEN_BANNER_REVIEW';
  END IF;

  SELECT approval_status INTO v_approval_status
  FROM public.app_banners WHERE id = p_banner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BANNER_NOT_FOUND'; END IF;
  IF v_approval_status <> 'pending' THEN RAISE EXCEPTION 'BANNER_NOT_PENDING_REVIEW'; END IF;

  UPDATE public.app_banners
  SET approval_status = p_decision,
      status = CASE WHEN p_decision = 'approved' THEN 'scheduled' ELSE 'paused' END,
      reviewed_by = v_actor,
      reviewed_at = now(),
      review_notes = NULLIF(btrim(COALESCE(p_notes, '')), ''),
      updated_at = now()
  WHERE id = p_banner_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.review_banner(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_banner(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_banner_delivery_status(p_banner_id uuid, p_status text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF NOT (public.is_admin_provinsi(v_actor) OR public.has_role(v_actor, 'super_admin'::public.app_role)) THEN
    RAISE EXCEPTION 'FORBIDDEN_BANNER_STATUS_CHANGE';
  END IF;
  IF p_status NOT IN ('active', 'paused', 'archived') THEN RAISE EXCEPTION 'INVALID_BANNER_STATUS'; END IF;
  UPDATE public.app_banners
  SET status = p_status, updated_at = now()
  WHERE id = p_banner_id AND approval_status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'BANNER_NOT_APPROVED'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.set_banner_delivery_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_banner_delivery_status(uuid, text) TO authenticated, service_role;

ALTER TABLE public.app_banner_interactions
  ADD COLUMN IF NOT EXISTS last_impression_at timestamptz;

REVOKE ALL ON FUNCTION public.record_banner_metric(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_banner_metric(p_banner_id uuid, p_metric text, p_placement text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_banner public.app_banners%ROWTYPE;
  v_rows integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'AUTHENTICATED_METRICS_ONLY'; END IF;
  IF p_placement NOT IN ('home', 'dashboard', 'events', 'learning') THEN RAISE EXCEPTION 'INVALID_BANNER_PLACEMENT'; END IF;
  IF p_metric NOT IN ('impression', 'click', 'dismiss') THEN RAISE EXCEPTION 'INVALID_BANNER_METRIC'; END IF;

  SELECT b.* INTO v_banner
  FROM public.app_banners b
  WHERE b.id = p_banner_id
    AND b.approval_status = 'approved'
    AND b.status IN ('active', 'scheduled')
    AND p_placement = ANY(b.placements)
    AND (b.start_at IS NULL OR b.start_at <= now())
    AND (b.end_at IS NULL OR b.end_at >= now())
    AND public.banner_audience_matches(b.target_all, b.target_roles, b.target_regions, NULL)
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_metric = 'click' AND v_banner.cta_url IS NULL THEN RETURN false; END IF;
  IF p_metric = 'dismiss' AND NOT v_banner.is_popup THEN RETURN false; END IF;

  IF p_metric = 'impression' THEN
    INSERT INTO public.app_banner_interactions (banner_id, user_id, last_impression_at, updated_at)
    VALUES (p_banner_id, v_actor, now(), now())
    ON CONFLICT (banner_id, user_id) DO UPDATE
      SET last_impression_at = now(), updated_at = now()
      WHERE public.app_banner_interactions.last_impression_at IS NULL
        OR public.app_banner_interactions.last_impression_at < now() - interval '1 hour';
  ELSIF p_metric = 'click' THEN
    INSERT INTO public.app_banner_interactions (banner_id, user_id, last_click_at, updated_at)
    VALUES (p_banner_id, v_actor, now(), now())
    ON CONFLICT (banner_id, user_id) DO UPDATE
      SET last_click_at = now(), updated_at = now()
      WHERE public.app_banner_interactions.last_click_at IS NULL
        OR public.app_banner_interactions.last_click_at < now() - interval '1 hour';
  ELSE
    INSERT INTO public.app_banner_interactions (banner_id, user_id, last_popup_at, last_dismiss_at, updated_at)
    VALUES (p_banner_id, v_actor, now(), now(), now())
    ON CONFLICT (banner_id, user_id) DO UPDATE
      SET last_popup_at = now(), last_dismiss_at = now(), updated_at = now()
      WHERE public.app_banner_interactions.last_dismiss_at IS NULL
        OR public.app_banner_interactions.last_dismiss_at < now() - (v_banner.popup_frequency_hours * interval '1 hour');
  END IF;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RETURN false; END IF;

  INSERT INTO public.app_banner_internal_writes (backend_pid, transaction_id, actor_id, banner_id, operation)
  VALUES (pg_backend_pid(), pg_current_xact_id(), v_actor, p_banner_id, 'metric');
  IF p_metric = 'impression' THEN
    UPDATE public.app_banners SET impressions = impressions + 1, updated_at = now() WHERE id = p_banner_id;
  ELSIF p_metric = 'click' THEN
    UPDATE public.app_banners SET clicks = clicks + 1, updated_at = now() WHERE id = p_banner_id;
  ELSE
    UPDATE public.app_banners SET dismissals = dismissals + 1, updated_at = now() WHERE id = p_banner_id;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.record_banner_metric(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_banner_metric(uuid, text, text) TO authenticated, service_role;

COMMIT;
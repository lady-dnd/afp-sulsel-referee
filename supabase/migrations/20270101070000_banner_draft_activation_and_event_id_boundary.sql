BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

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
    NEW.priority, NEW.is_popup, NEW.popup_frequency_hours, NEW.is_sponsor, NEW.sponsor_label,
    NEW.event_id
  ) IS DISTINCT FROM ROW(
    OLD.title, OLD.summary, OLD.category, OLD.placements,
    OLD.desktop_image_path, OLD.mobile_image_path, OLD.cta_label, OLD.cta_url,
    OLD.target_all, OLD.target_roles, OLD.target_regions, OLD.start_at, OLD.end_at,
    OLD.priority, OLD.is_popup, OLD.popup_frequency_hours, OLD.is_sponsor, OLD.sponsor_label,
    OLD.event_id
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

CREATE OR REPLACE FUNCTION public.activate_banner_draft(p_banner_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_banner public.app_banners%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF NOT (public.is_admin_provinsi(v_actor) OR public.has_role(v_actor, 'super_admin'::public.app_role)) THEN
    RAISE EXCEPTION 'FORBIDDEN_BANNER_ACTIVATE';
  END IF;

  SELECT * INTO v_banner FROM public.app_banners WHERE id = p_banner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BANNER_NOT_FOUND'; END IF;
  IF v_banner.approval_status NOT IN ('draft', 'rejected', 'pending') THEN
    RAISE EXCEPTION 'BANNER_NOT_ACTIVATABLE';
  END IF;
  IF v_banner.end_at IS NOT NULL AND v_banner.end_at <= now() THEN
    RAISE EXCEPTION 'BANNER_EXPIRED';
  END IF;

  UPDATE public.app_banners
  SET approval_status = 'approved',
      status = CASE
        WHEN v_banner.start_at IS NOT NULL AND v_banner.start_at > now() THEN 'scheduled'
        ELSE 'active'
      END,
      reviewed_by = v_actor,
      reviewed_at = now(),
      review_notes = NULL,
      updated_at = now()
  WHERE id = p_banner_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.activate_banner_draft(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_banner_draft(uuid) TO authenticated, service_role;

COMMIT;
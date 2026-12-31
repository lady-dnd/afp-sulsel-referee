BEGIN;

CREATE TABLE IF NOT EXISTS public.app_banner_interactions (
  banner_id uuid NOT NULL REFERENCES public.app_banners(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_popup_at timestamptz,
  last_click_at timestamptz,
  last_dismiss_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (banner_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_app_banner_interactions_user
  ON public.app_banner_interactions(user_id, updated_at DESC);

ALTER TABLE public.app_banner_interactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "App banner interactions own rows" ON public.app_banner_interactions;
CREATE POLICY "App banner interactions own rows"
ON public.app_banner_interactions FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.get_banner_popup_last_seen(p_banner_id uuid)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.last_dismiss_at
  FROM public.app_banner_interactions i
  WHERE i.banner_id = p_banner_id
    AND i.user_id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_banner_popup_last_seen(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_banner_popup_last_seen(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_banner_metric(p_banner_id uuid, p_metric text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_user_id uuid := auth.uid();
BEGIN
  IF p_metric = 'impression' THEN
    UPDATE public.app_banners SET impressions = impressions + 1, updated_at = now()
    WHERE id = p_banner_id AND approval_status = 'approved';
  ELSIF p_metric = 'click' THEN
    UPDATE public.app_banners SET clicks = clicks + 1, updated_at = now()
    WHERE id = p_banner_id AND approval_status = 'approved';
    IF v_user_id IS NOT NULL THEN
      INSERT INTO public.app_banner_interactions (banner_id, user_id, last_click_at, updated_at)
      VALUES (p_banner_id, v_user_id, now(), now())
      ON CONFLICT (banner_id, user_id)
      DO UPDATE SET last_click_at = now(), updated_at = now();
    END IF;
  ELSIF p_metric = 'dismiss' THEN
    UPDATE public.app_banners SET dismissals = dismissals + 1, updated_at = now()
    WHERE id = p_banner_id AND approval_status = 'approved';
    IF v_user_id IS NOT NULL THEN
      INSERT INTO public.app_banner_interactions (banner_id, user_id, last_popup_at, last_dismiss_at, updated_at)
      VALUES (p_banner_id, v_user_id, now(), now(), now())
      ON CONFLICT (banner_id, user_id)
      DO UPDATE SET last_popup_at = now(), last_dismiss_at = now(), updated_at = now();
    END IF;
  ELSE
    RAISE EXCEPTION 'INVALID_BANNER_METRIC';
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_banner_metric(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_banner_metric(uuid, text) TO anon, authenticated, service_role;

COMMIT;;

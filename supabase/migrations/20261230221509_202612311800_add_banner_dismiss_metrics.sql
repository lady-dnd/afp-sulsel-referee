BEGIN;

ALTER TABLE public.app_banners
  ADD COLUMN IF NOT EXISTS dismissals bigint NOT NULL DEFAULT 0;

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
  ELSIF p_metric = 'dismiss' THEN
    UPDATE public.app_banners SET dismissals = dismissals + 1, updated_at = now()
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

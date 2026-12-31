BEGIN;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_cleanup_after timestamptz,
  ADD COLUMN IF NOT EXISTS email text;
CREATE INDEX IF NOT EXISTS idx_profiles_rejected_cleanup
  ON public.profiles (auth_cleanup_after)
  WHERE registration_status = 'rejected';
UPDATE public.profiles
SET auth_cleanup_after = coalesce(approved_at, updated_at, created_at) + interval '24 hours'
WHERE registration_status = 'rejected'
  AND auth_cleanup_after IS NULL;
CREATE OR REPLACE FUNCTION public.set_rejected_registration_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.registration_status = 'rejected' AND OLD.registration_status IS DISTINCT FROM NEW.registration_status THEN
    NEW.auth_cleanup_after := now() + interval '24 hours';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_profiles_rejected_cleanup ON public.profiles;
CREATE TRIGGER trg_profiles_rejected_cleanup
BEFORE UPDATE OF registration_status ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.set_rejected_registration_cleanup();
CREATE OR REPLACE FUNCTION public.check_rejected_registration_email(_email text)
RETURNS TABLE (blocked boolean, retry_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(_email, '')));
  v_retry_at timestamptz;
BEGIN
  IF v_email = '' THEN
    RETURN QUERY SELECT false, NULL::timestamptz;
    RETURN;
  END IF;

  SELECT p.auth_cleanup_after
  INTO v_retry_at
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  WHERE p.registration_status = 'rejected'
    AND lower(coalesce(p.email, u.email, '')) = v_email
  ORDER BY p.auth_cleanup_after DESC
  LIMIT 1;

  IF v_retry_at IS NOT NULL AND v_retry_at > now() THEN
    RETURN QUERY SELECT true, v_retry_at;
  ELSE
    RETURN QUERY SELECT false, NULL::timestamptz;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.check_rejected_registration_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rejected_registration_email(text) TO anon, authenticated;
CREATE OR REPLACE FUNCTION public.reject_registration(_user_id uuid, _reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF btrim(coalesce(_reason, '')) = '' THEN RAISE EXCEPTION 'REGISTRATION_REJECTION_REASON_REQUIRED'; END IF;
  IF NOT public.can_approve_registration(v_actor, _user_id) THEN RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE'; END IF;

  UPDATE public.registration_submissions
  SET status = 'rejected', revision_reason = btrim(_reason), reviewed_at = now(), reviewed_by = v_actor, updated_at = now()
  WHERE user_id = _user_id;

  UPDATE public.profiles
  SET registration_status = 'rejected', rejected_reason = btrim(_reason), approved_at = now(), approved_by = v_actor,
      auth_cleanup_after = now() + interval '24 hours',
      registration_review_status = 'rejected', registration_review_notes = btrim(_reason),
      registration_reviewed_by = v_actor, registration_reviewed_at = now(), updated_at = now()
  WHERE id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_registration(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_registration(uuid, text) TO authenticated, service_role;
COMMIT;

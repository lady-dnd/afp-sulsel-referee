BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE OR REPLACE FUNCTION public.submit_registration_review()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_payload jsonb := '{}'::jsonb;
  v_missing text[] := '{}';
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor FOR UPDATE;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;

  SELECT coalesce(payload, '{}'::jsonb) INTO v_payload
  FROM public.registration_submissions WHERE user_id = v_actor;

  IF btrim(coalesce(v_profile.full_name, '')) = ''
    OR v_profile.birth_date IS NULL
    OR v_profile.kabupaten_kota_id IS NULL
    OR coalesce(v_profile.is_profile_complete, false) = false THEN
    v_missing := array_append(v_missing, 'PROFILE_DATA');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.registration_documents
    WHERE user_id = v_actor AND document_type = 'ktp'
  ) AND v_profile.ktp_photo_url IS NULL THEN
    v_missing := array_append(v_missing, 'KTP');
  END IF;

  IF v_profile.requested_role = 'wasit' THEN
    IF v_profile.profile_photo_url IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.registration_documents
        WHERE user_id = v_actor AND document_type = 'profile_photo'
      ) THEN
      v_missing := array_append(v_missing, 'PROFILE_PHOTO');
    END IF;
    IF btrim(coalesce(v_profile.license_level, '')) = '' THEN v_missing := array_append(v_missing, 'LICENSE_LEVEL'); END IF;
    IF v_profile.license_expiry IS NULL THEN v_missing := array_append(v_missing, 'LICENSE_EXPIRY'); END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type = 'license'
    ) AND v_profile.license_photo_url IS NULL THEN
      v_missing := array_append(v_missing, 'LICENSE_DOCUMENT');
    END IF;
  ELSIF v_profile.requested_role = 'panitia' THEN
    IF btrim(coalesce(v_payload->>'organization_name', '')) = '' THEN v_missing := array_append(v_missing, 'ORGANIZER_NAME'); END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type = 'organizer_assignment'
    ) THEN v_missing := array_append(v_missing, 'ORGANIZER_ASSIGNMENT'); END IF;
  ELSIF v_profile.requested_role = 'manajer_klub' THEN
    IF btrim(coalesce(v_payload->>'organization_name', '')) = '' THEN v_missing := array_append(v_missing, 'CLUB_NAME'); END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type = 'club_assignment'
    ) THEN v_missing := array_append(v_missing, 'CLUB_ASSIGNMENT'); END IF;
  ELSIF v_profile.requested_role = 'official_sekolah' THEN
    IF btrim(coalesce(v_payload->>'organization_name', '')) = '' THEN v_missing := array_append(v_missing, 'SCHOOL_NAME'); END IF;
    IF btrim(coalesce(v_payload->>'organization_npsn', '')) !~ '^\d{8}$' THEN v_missing := array_append(v_missing, 'NPSN'); END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type = 'school_assignment'
    ) THEN v_missing := array_append(v_missing, 'SCHOOL_ASSIGNMENT'); END IF;
  ELSE
    v_missing := array_append(v_missing, 'REQUESTED_ROLE');
  END IF;

  IF array_length(v_missing, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'INCOMPLETE_REGISTRATION:%', array_to_string(v_missing, ',');
  END IF;

  UPDATE public.registration_submissions
  SET status = 'submitted', submitted_at = now(), revision_reason = NULL,
      reviewed_at = NULL, reviewed_by = NULL, updated_at = now()
  WHERE user_id = v_actor;

  UPDATE public.profiles
  SET registration_review_status = 'submitted', registration_review_submitted_at = now(),
      registration_review_notes = NULL, registration_reviewed_by = NULL,
      registration_reviewed_at = NULL, updated_at = now()
  WHERE id = v_actor;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_registration_review() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_registration_review() TO authenticated, service_role;

COMMIT;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.registration_submissions') IS NULL
    OR to_regclass('public.registration_documents') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.school_managers') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: registration review dependencies are missing';
  END IF;
  IF to_regprocedure('public.submit_registration_review()') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: submit_registration_review() is missing';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.submit_registration_review()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_submission public.registration_submissions%ROWTYPE;
  v_payload jsonb := '{}'::jsonb;
  v_missing text[] := '{}';
  v_school_name text;
  v_school_npsn text;
  v_existing_school public.schools%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor FOR UPDATE;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;

  SELECT * INTO v_submission FROM public.registration_submissions WHERE user_id = v_actor FOR UPDATE;
  IF v_submission.status = 'submitted' OR v_profile.registration_review_status = 'submitted' THEN
    RETURN true;
  END IF;
  v_payload := coalesce(v_submission.payload, '{}'::jsonb);

  IF btrim(coalesce(v_profile.full_name, '')) = ''
    OR v_profile.birth_date IS NULL
    OR v_profile.kabupaten_kota_id IS NULL
    OR coalesce(v_profile.is_profile_complete, false) = false THEN
    v_missing := array_append(v_missing, 'PROFILE_DATA');
  END IF;

  IF v_profile.profile_photo_url IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'profile_photo') THEN
    v_missing := array_append(v_missing, 'PROFILE_PHOTO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'ktp')
    AND v_profile.ktp_photo_url IS NULL THEN
    v_missing := array_append(v_missing, 'KTP');
  END IF;

  IF v_profile.requested_role = 'wasit' THEN
    IF btrim(coalesce(v_profile.license_level, '')) = '' THEN v_missing := array_append(v_missing, 'LICENSE_LEVEL'); END IF;
    IF v_profile.license_expiry IS NULL THEN v_missing := array_append(v_missing, 'LICENSE_EXPIRY'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'license')
      AND v_profile.license_photo_url IS NULL THEN v_missing := array_append(v_missing, 'LICENSE_DOCUMENT'); END IF;
  ELSIF v_profile.requested_role = 'panitia' THEN
    IF btrim(coalesce(v_payload->>'organization_name', '')) = '' THEN v_missing := array_append(v_missing, 'ORGANIZER_NAME'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'organizer_assignment') THEN v_missing := array_append(v_missing, 'ORGANIZER_ASSIGNMENT'); END IF;
  ELSIF v_profile.requested_role = 'manajer_klub' THEN
    IF btrim(coalesce(v_payload->>'organization_name', '')) = '' THEN v_missing := array_append(v_missing, 'CLUB_NAME'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'club_assignment') THEN v_missing := array_append(v_missing, 'CLUB_ASSIGNMENT'); END IF;
  ELSIF v_profile.requested_role = 'official_sekolah' THEN
    v_school_name := NULLIF(btrim(coalesce(v_payload->>'organization_name', '')), '');
    v_school_npsn := NULLIF(btrim(coalesce(v_payload->>'organization_npsn', '')), '');

    IF v_school_name IS NULL THEN v_missing := array_append(v_missing, 'SCHOOL_NAME'); END IF;
    IF v_school_npsn IS NULL OR v_school_npsn !~ '^\d{8}$' THEN v_missing := array_append(v_missing, 'NPSN'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'school_assignment') THEN v_missing := array_append(v_missing, 'SCHOOL_ASSIGNMENT'); END IF;

    IF v_school_name IS NOT NULL AND v_school_npsn IS NOT NULL THEN
      SELECT * INTO v_existing_school FROM public.schools WHERE npsn = v_school_npsn;
      IF v_existing_school.id IS NOT NULL THEN
        IF lower(regexp_replace(btrim(v_existing_school.name), '[^[:alnum:]]+', ' ', 'g'))
           IS DISTINCT FROM lower(regexp_replace(v_school_name, '[^[:alnum:]]+', ' ', 'g')) THEN
          RAISE EXCEPTION 'SCHOOL_NAME_NPSN_MISMATCH';
        END IF;
        IF v_existing_school.owner_user_id IS NOT NULL
           AND v_existing_school.owner_user_id IS DISTINCT FROM v_actor THEN
          RAISE EXCEPTION 'SCHOOL_ALREADY_REGISTERED';
        END IF;
        IF EXISTS (
          SELECT 1 FROM public.school_managers manager
          WHERE manager.school_id = v_existing_school.id
            AND manager.is_active = true
            AND manager.user_id IS DISTINCT FROM v_actor
        ) THEN
          RAISE EXCEPTION 'SCHOOL_ALREADY_REGISTERED';
        END IF;
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.registration_submissions submission
        JOIN public.profiles submission_profile ON submission_profile.id = submission.user_id
        WHERE submission.user_id IS DISTINCT FROM v_actor
          AND submission.status = 'submitted'
          AND submission_profile.requested_role = 'official_sekolah'
          AND (
            submission.payload->>'organization_npsn' = v_school_npsn
            OR lower(regexp_replace(coalesce(submission.payload->>'organization_name', ''), '[^[:alnum:]]+', ' ', 'g'))
               = lower(regexp_replace(v_school_name, '[^[:alnum:]]+', ' ', 'g'))
          )
      ) THEN
        RAISE EXCEPTION 'SCHOOL_REGISTRATION_ALREADY_PENDING';
      END IF;
    END IF;
  ELSIF v_profile.requested_role = 'pelatih' THEN
    IF coalesce(
         NULLIF(btrim(v_payload->>'coach_license_number'), ''),
         NULLIF(btrim(v_payload->>'coach_license_level'), ''),
         ''
       ) = ''
      AND NOT EXISTS (
        SELECT 1 FROM public.registration_documents
        WHERE user_id = v_actor AND document_type IN ('coach_license', 'coach_recommendation')
          AND review_status IN ('pending', 'verified')
      ) THEN
      v_missing := array_append(v_missing, 'COACH_CREDENTIAL');
    END IF;
  ELSIF v_profile.requested_role = 'pemantau' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type = 'observer_assignment'
        AND review_status IN ('pending', 'verified')
    ) AND btrim(coalesce(v_payload->>'observer_experience', '')) = '' THEN
      v_missing := array_append(v_missing, 'OBSERVER_ASSIGNMENT');
    END IF;
  ELSIF v_profile.requested_role = 'pemain' THEN
    IF btrim(coalesce(v_payload->>'primary_position', '')) = '' THEN v_missing := array_append(v_missing, 'PRIMARY_POSITION'); END IF;
    IF btrim(coalesce(v_payload->>'birth_place', '')) = '' THEN v_missing := array_append(v_missing, 'BIRTH_PLACE'); END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type IN ('ktp', 'birth_certificate', 'player_identity')
        AND review_status IN ('pending', 'verified')
    ) THEN
      v_missing := array_append(v_missing, 'PLAYER_IDENTITY_DOCUMENT');
    END IF;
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
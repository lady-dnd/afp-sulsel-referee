BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE OR REPLACE FUNCTION public.get_registration_dossier(_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_submission public.registration_submissions%ROWTYPE;
  v_documents jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF v_actor <> _user_id AND NOT public.can_approve_registration(v_actor, _user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = _user_id;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  SELECT * INTO v_submission FROM public.registration_submissions WHERE user_id = _user_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', document_row.id,
    'document_type', document_row.document_type,
    'file_path', document_row.file_path,
    'file_name', document_row.file_name,
    'mime_type', document_row.mime_type,
    'file_size', document_row.file_size,
    'status', document_row.review_status,
    'review_notes', document_row.revision_reason,
    'reviewed_at', document_row.reviewed_at,
    'created_at', document_row.created_at
  ) ORDER BY document_row.created_at DESC), '[]'::jsonb)
  INTO v_documents
  FROM public.registration_documents AS document_row
  WHERE document_row.user_id = _user_id;

  RETURN jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'full_name', v_profile.full_name,
      'email', v_profile.email,
      'birth_date', v_profile.birth_date,
      'occupation', v_profile.occupation,
      'kabupaten_kota_id', v_profile.kabupaten_kota_id,
      'requested_role', v_profile.requested_role,
      'profile_photo_url', v_profile.profile_photo_url,
      'ktp_photo_url', v_profile.ktp_photo_url,
      'license_level', v_profile.license_level,
      'license_expiry', v_profile.license_expiry,
      'license_photo_url', v_profile.license_photo_url,
      'is_profile_complete', v_profile.is_profile_complete,
      'registration_status', v_profile.registration_status,
      'registration_review_status', v_profile.registration_review_status,
      'registration_review_submitted_at', v_profile.registration_review_submitted_at,
      'registration_review_notes', v_profile.registration_review_notes,
      'payload', coalesce(v_submission.payload, '{}'::jsonb)
    ),
    'documents', v_documents
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_registration_dossier(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_registration_dossier(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.approve_registration(_user_id uuid, _role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_submission public.registration_submissions%ROWTYPE;
  v_school_id uuid;
  v_school_name text;
  v_school_npsn text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF _role NOT IN ('wasit', 'panitia', 'manajer_klub', 'official_sekolah') THEN RAISE EXCEPTION 'INVALID_ROLE'; END IF;
  IF NOT public.can_approve_registration(v_actor, _user_id) THEN RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE'; END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.registration_submissions
    WHERE user_id = _user_id AND status = 'submitted'
  ) AND v_profile.registration_review_status IS DISTINCT FROM 'submitted' THEN
    RAISE EXCEPTION 'REGISTRATION_NOT_SUBMITTED_FOR_REVIEW';
  END IF;
  IF coalesce(v_profile.is_profile_complete, false) = false THEN RAISE EXCEPTION 'REGISTRATION_PROFILE_INCOMPLETE'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.registration_documents
    WHERE user_id = _user_id AND document_type = 'ktp' AND review_status IN ('pending', 'verified')
  ) AND NOT EXISTS (
    SELECT 1 FROM public.account_registration_documents
    WHERE user_id = _user_id AND document_type = 'ktp' AND status IN ('pending', 'verified')
  ) AND v_profile.ktp_photo_url IS NULL THEN RAISE EXCEPTION 'REGISTRATION_KTP_INCOMPLETE'; END IF;

  IF _role = 'wasit' THEN
    IF btrim(coalesce(v_profile.license_level, '')) = '' THEN RAISE EXCEPTION 'REGISTRATION_LICENSE_LEVEL_INCOMPLETE'; END IF;
    IF v_profile.license_expiry IS NULL THEN RAISE EXCEPTION 'REGISTRATION_LICENSE_EXPIRY_INCOMPLETE'; END IF;
  ELSIF _role = 'panitia' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = _user_id AND document_type = 'organizer_assignment' AND review_status IN ('pending', 'verified')
    ) THEN RAISE EXCEPTION 'REGISTRATION_ORGANIZER_DOCUMENTS_INCOMPLETE'; END IF;
  ELSIF _role = 'manajer_klub' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = _user_id AND document_type = 'club_assignment' AND review_status IN ('pending', 'verified')
    ) THEN RAISE EXCEPTION 'REGISTRATION_CLUB_DOCUMENTS_INCOMPLETE'; END IF;
  ELSIF _role = 'official_sekolah' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = _user_id AND document_type = 'school_assignment' AND review_status IN ('pending', 'verified')
    ) THEN RAISE EXCEPTION 'REGISTRATION_SCHOOL_DOCUMENTS_INCOMPLETE'; END IF;

    SELECT * INTO v_submission FROM public.registration_submissions WHERE user_id = _user_id;
    v_school_name := NULLIF(btrim(coalesce(v_submission.payload->>'organization_name', '')), '');
    v_school_npsn := NULLIF(btrim(coalesce(v_submission.payload->>'organization_npsn', '')), '');
    IF v_school_name IS NULL OR v_school_npsn IS NULL OR v_school_npsn !~ '^\d{8}$' THEN
      RAISE EXCEPTION 'REGISTRATION_SCHOOL_PROFILE_INCOMPLETE';
    END IF;
  END IF;

  UPDATE public.registration_submissions
  SET status = 'approved', reviewed_at = now(), reviewed_by = v_actor, revision_reason = NULL, updated_at = now()
  WHERE user_id = _user_id;

  UPDATE public.profiles
  SET registration_status = 'approved', requested_role = _role, rejected_reason = NULL,
      approved_at = now(), approved_by = v_actor,
      registration_review_status = 'approved', registration_review_notes = NULL,
      registration_reviewed_by = v_actor, registration_reviewed_at = now(), updated_at = now()
  WHERE id = _user_id;

  DELETE FROM public.user_roles WHERE user_id = _user_id AND role IS NULL;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role::public.app_role
  ) THEN
    INSERT INTO public.user_roles (user_id, email, role)
    VALUES (_user_id, v_profile.email, _role::public.app_role);
  END IF;

  IF _role = 'official_sekolah' THEN
    SELECT id INTO v_school_id
    FROM public.schools
    WHERE npsn = v_school_npsn;

    IF v_school_id IS NULL THEN
      INSERT INTO public.schools (
        name, npsn, kabupaten_kota_id, owner_user_id, is_verified
      ) VALUES (
        v_school_name, v_school_npsn, v_profile.kabupaten_kota_id, _user_id, false
      )
      RETURNING id INTO v_school_id;
    END IF;

    INSERT INTO public.school_managers (school_id, user_id, is_active)
    VALUES (v_school_id, _user_id, true)
    ON CONFLICT (school_id, user_id) DO UPDATE SET is_active = true;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_registration(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_registration(uuid, text) TO authenticated, service_role;

COMMIT;

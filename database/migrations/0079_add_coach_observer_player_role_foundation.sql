BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS players_user_id_unique_idx
  ON public.players (user_id) WHERE user_id IS NOT NULL;

ALTER TABLE public.tournament_official_directory
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tournament_official_directory_user_id_unique_idx
  ON public.tournament_official_directory (user_id) WHERE user_id IS NOT NULL;

ALTER TABLE public.registration_documents
  DROP CONSTRAINT IF EXISTS registration_documents_type_check;
ALTER TABLE public.registration_documents
  ADD CONSTRAINT registration_documents_type_check
  CHECK (document_type IN (
    'profile_photo','ktp','license','organizer_assignment','club_assignment','school_assignment',
    'organization_legal_document','organization_verification','coach_license','coach_recommendation',
    'observer_assignment','birth_certificate','coach_profile','observer_profile','player_identity'
  ));

CREATE OR REPLACE FUNCTION public.can_approve_registration(_admin_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() = _admin_id
    AND EXISTS (
      SELECT 1 FROM public.profiles target
      WHERE target.id = _user_id
    )
    AND CASE
      WHEN (SELECT target.requested_role FROM public.profiles target WHERE target.id = _user_id) = 'pemantau'
        THEN public.is_admin_provinsi(_admin_id)
          OR public.has_role(_admin_id, 'super_admin'::public.app_role)
      WHEN (SELECT target.requested_role FROM public.profiles target WHERE target.id = _user_id) IN ('pelatih', 'pemain')
        THEN public.is_admin_provinsi(_admin_id)
          OR public.has_role(_admin_id, 'super_admin'::public.app_role)
          OR (
            public.has_role(_admin_id, 'admin_kab_kota'::public.app_role)
            AND (SELECT target.kabupaten_kota_id FROM public.profiles target WHERE target.id = _user_id)
              = public.get_user_kabupaten_kota(_admin_id)
          )
      ELSE
        public.is_admin_provinsi(_admin_id)
        OR public.has_role(_admin_id, 'super_admin'::public.app_role)
        OR (
          public.has_role(_admin_id, 'admin_kab_kota'::public.app_role)
          AND (SELECT target.kabupaten_kota_id FROM public.profiles target WHERE target.id = _user_id)
            = public.get_user_kabupaten_kota(_admin_id)
        )
    END;
$$;
REVOKE ALL ON FUNCTION public.can_approve_registration(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_approve_registration(uuid, uuid) TO authenticated, service_role;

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
  v_payload jsonb;
  v_missing text[] := '{}';
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor FOR UPDATE;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;

  SELECT * INTO v_submission FROM public.registration_submissions WHERE user_id = v_actor;
  v_payload := coalesce(v_submission.payload, '{}'::jsonb);

  IF btrim(coalesce(v_profile.full_name, '')) = ''
    OR v_profile.birth_date IS NULL
    OR v_profile.kabupaten_kota_id IS NULL
    OR coalesce(v_profile.is_profile_complete, false) = false THEN
    v_missing := array_append(v_missing, 'PROFILE_DATA');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.registration_documents
    WHERE user_id = v_actor AND document_type = 'ktp' AND review_status IN ('pending','verified')
  ) AND v_profile.ktp_photo_url IS NULL THEN
    v_missing := array_append(v_missing, 'KTP');
  END IF;

  IF v_profile.profile_photo_url IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type = 'profile_photo' AND review_status IN ('pending','verified')
    ) THEN
    v_missing := array_append(v_missing, 'PROFILE_PHOTO');
  END IF;

  IF v_profile.requested_role = 'wasit' THEN
    IF btrim(coalesce(v_profile.license_level, '')) = '' THEN v_missing := array_append(v_missing, 'LICENSE_LEVEL'); END IF;
    IF v_profile.license_expiry IS NULL THEN v_missing := array_append(v_missing, 'LICENSE_EXPIRY'); END IF;
  ELSIF v_profile.requested_role = 'pelatih' THEN
    IF btrim(coalesce(v_payload->>'coach_license_number', v_payload->>'coach_license_level', '')) = ''
      AND NOT EXISTS (
        SELECT 1 FROM public.registration_documents
        WHERE user_id = v_actor AND document_type IN ('coach_license','coach_recommendation')
          AND review_status IN ('pending','verified')
      ) THEN
      v_missing := array_append(v_missing, 'COACH_CREDENTIAL');
    END IF;
  ELSIF v_profile.requested_role = 'pemantau' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type = 'observer_assignment' AND review_status IN ('pending','verified')
    ) AND btrim(coalesce(v_payload->>'observer_experience', '')) = '' THEN
      v_missing := array_append(v_missing, 'OBSERVER_ASSIGNMENT');
    END IF;
  ELSIF v_profile.requested_role = 'pemain' THEN
    IF btrim(coalesce(v_payload->>'primary_position', '')) = '' THEN v_missing := array_append(v_missing, 'PRIMARY_POSITION'); END IF;
    IF btrim(coalesce(v_payload->>'birth_place', '')) = '' THEN v_missing := array_append(v_missing, 'BIRTH_PLACE'); END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = v_actor AND document_type IN ('ktp','birth_certificate','player_identity')
        AND review_status IN ('pending','verified')
    ) THEN
      v_missing := array_append(v_missing, 'PLAYER_IDENTITY_DOCUMENT');
    END IF;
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

CREATE OR REPLACE FUNCTION public.upsert_registration_document(
  p_document_type text,
  p_file_path text,
  p_file_name text DEFAULT NULL,
  p_mime_type text DEFAULT NULL,
  p_file_size bigint DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_submission_id uuid;
  v_document_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF p_mime_type IS NOT NULL AND p_mime_type NOT IN ('application/pdf','image/jpeg','image/png') THEN RAISE EXCEPTION 'DOCUMENT_FORMAT_NOT_ALLOWED'; END IF;
  IF p_file_size IS NOT NULL AND p_file_size > 5242880 THEN RAISE EXCEPTION 'DOCUMENT_SIZE_LIMIT_EXCEEDED'; END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;
  IF p_document_type NOT IN (
    'profile_photo','ktp','license','organizer_assignment','club_assignment','school_assignment',
    'organization_legal_document','organization_verification','coach_license','coach_recommendation',
    'observer_assignment','birth_certificate','coach_profile','observer_profile','player_identity'
  ) THEN RAISE EXCEPTION 'INVALID_DOCUMENT_TYPE'; END IF;

  INSERT INTO public.registration_submissions (user_id, status)
  VALUES (v_actor, 'draft')
  ON CONFLICT (user_id) DO UPDATE SET status = CASE
    WHEN public.registration_submissions.status IN ('submitted','needs_revision') THEN public.registration_submissions.status
    ELSE 'draft'
  END, updated_at = now()
  RETURNING id INTO v_submission_id;

  INSERT INTO public.registration_documents (
    submission_id,user_id,document_type,file_name,file_path,file_size,mime_type,
    review_status,revision_reason,reviewed_by,reviewed_at
  ) VALUES (
    v_submission_id,v_actor,p_document_type,COALESCE(NULLIF(btrim(coalesce(p_file_name,'')),''),p_document_type),
    p_file_path,p_file_size,p_mime_type,'pending',NULL,NULL,NULL
  )
  ON CONFLICT (user_id, document_type)
  DO UPDATE SET submission_id=EXCLUDED.submission_id,file_name=EXCLUDED.file_name,file_path=EXCLUDED.file_path,
    file_size=EXCLUDED.file_size,mime_type=EXCLUDED.mime_type,review_status='pending',revision_reason=NULL,
    reviewed_by=NULL,reviewed_at=NULL,updated_at=now()
  RETURNING id INTO v_document_id;
  RETURN v_document_id;
END;
$$;
REVOKE ALL ON FUNCTION public.upsert_registration_document(text,text,text,text,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_registration_document(text,text,text,text,bigint) TO authenticated, service_role;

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
  v_official_id uuid;
  v_phone text;
  v_nik text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF _role NOT IN ('wasit','panitia','manajer_klub','official_sekolah','pelatih','pemantau','pemain') THEN RAISE EXCEPTION 'INVALID_ROLE'; END IF;
  IF _role = 'pemantau' AND NOT (public.is_admin_provinsi(v_actor) OR public.has_role(v_actor,'super_admin'::public.app_role)) THEN
    RAISE EXCEPTION 'FORBIDDEN_OBSERVER_APPROVAL';
  END IF;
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

  IF NOT EXISTS (
    SELECT 1 FROM public.registration_documents
    WHERE user_id = _user_id AND document_type = 'ktp' AND review_status IN ('pending','verified')
  ) AND v_profile.ktp_photo_url IS NULL THEN RAISE EXCEPTION 'REGISTRATION_KTP_INCOMPLETE'; END IF;

  SELECT * INTO v_submission FROM public.registration_submissions WHERE user_id = _user_id;

  IF _role = 'pelatih' THEN
    v_nik := NULLIF(btrim(coalesce(v_submission.payload->>'nik','')), '');
    IF v_nik IS NOT NULL AND v_nik ~ '^[0-9]{16}$' THEN
      SELECT account_registration_contacts.whatsapp_number INTO v_phone
      FROM public.account_registration_contacts
      WHERE user_id = _user_id;
      SELECT id INTO v_official_id
      FROM public.tournament_official_directory
      WHERE nik = v_nik;
      IF v_official_id IS NULL THEN
        INSERT INTO public.tournament_official_directory (
          nik,full_name,phone,license_type,license_number,is_active,created_by,user_id
        ) VALUES (
          v_nik,coalesce(NULLIF(btrim(v_profile.full_name),''),v_profile.email),
          coalesce(NULLIF(v_phone,''),'628000000000'),
          coalesce(NULLIF(v_submission.payload->>'coach_license_level',''),'Belum Berlisensi'),
          NULLIF(v_submission.payload->>'coach_license_number',''),true,_user_id,_user_id
        ) RETURNING id INTO v_official_id;
      ELSE
        UPDATE public.tournament_official_directory
        SET user_id = _user_id, full_name = coalesce(NULLIF(btrim(v_profile.full_name),''),full_name),
            is_active=true, updated_at=now()
        WHERE id=v_official_id AND (user_id IS NULL OR user_id=_user_id);
      END IF;
    END IF;
  ELSIF _role = 'pemain' THEN
    IF btrim(coalesce(v_submission.payload->>'primary_position','')) = '' THEN
      RAISE EXCEPTION 'REGISTRATION_PRIMARY_POSITION_INCOMPLETE';
    END IF;
  END IF;

  UPDATE public.registration_submissions
  SET status='approved',reviewed_at=now(),reviewed_by=v_actor,revision_reason=NULL,updated_at=now()
  WHERE user_id=_user_id;
  UPDATE public.profiles
  SET registration_status='approved',requested_role=_role,rejected_reason=NULL,
      approved_at=now(),approved_by=v_actor,registration_review_status='approved',
      registration_review_notes=NULL,registration_reviewed_by=v_actor,
      registration_reviewed_at=now(),updated_at=now()
  WHERE id=_user_id;

  DELETE FROM public.user_roles WHERE user_id=_user_id AND role IS NULL;
  INSERT INTO public.user_roles (user_id,email,role)
  VALUES (_user_id,v_profile.email,_role::public.app_role)
  ON CONFLICT (user_id,role) DO UPDATE SET email=EXCLUDED.email;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_registration(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_registration(uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.link_approved_player_user(_user_id uuid, _player_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF NOT (public.is_admin_provinsi(v_actor) OR public.has_role(v_actor,'super_admin'::public.app_role)
    OR (public.has_role(v_actor,'admin_kab_kota'::public.app_role)
      AND public.get_user_kabupaten_kota(v_actor)=(SELECT kabupaten_kota_id FROM public.profiles WHERE id=_user_id)))
  THEN RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE'; END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id=_user_id;
  IF v_profile.registration_status IS DISTINCT FROM 'approved' OR v_profile.requested_role IS DISTINCT FROM 'pemain'
  THEN RAISE EXCEPTION 'PLAYER_ACCOUNT_NOT_APPROVED'; END IF;

  UPDATE public.players SET user_id=_user_id, updated_at=now()
  WHERE id=_player_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PLAYER_NOT_FOUND'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.link_approved_player_user(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_approved_player_user(uuid,uuid) TO authenticated, service_role;

COMMIT;

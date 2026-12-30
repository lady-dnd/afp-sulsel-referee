BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE IF NOT EXISTS public.registration_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'draft',
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid,
  revision_reason text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registration_submissions_status_check
    CHECK (status IN ('draft', 'submitted', 'needs_revision', 'approved', 'rejected'))
);

ALTER TABLE public.registration_submissions
  ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.registration_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.registration_submissions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  file_name text NOT NULL,
  file_path text NOT NULL,
  file_size bigint,
  mime_type text,
  review_status text NOT NULL DEFAULT 'pending',
  revision_reason text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registration_documents_type_check
    CHECK (document_type IN ('profile_photo', 'ktp', 'license', 'organizer_assignment', 'club_assignment', 'school_assignment', 'organization_legal_document', 'organization_verification')),
  CONSTRAINT registration_documents_review_status_check
    CHECK (review_status IN ('pending', 'verified', 'rejected'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_documents_active
  ON public.registration_documents (user_id, document_type);
CREATE INDEX IF NOT EXISTS idx_registration_documents_submission
  ON public.registration_documents (submission_id, document_type);

ALTER TABLE public.registration_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.registration_submissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.registration_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.registration_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.registration_documents TO authenticated;

DROP POLICY IF EXISTS "Registration submissions owner read" ON public.registration_submissions;
CREATE POLICY "Registration submissions owner read" ON public.registration_submissions
FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Registration submissions owner write" ON public.registration_submissions;
CREATE POLICY "Registration submissions owner write" ON public.registration_submissions
FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Registration submissions admin review" ON public.registration_submissions;
CREATE POLICY "Registration submissions admin review" ON public.registration_submissions
FOR SELECT TO authenticated USING (
  public.is_admin_provinsi(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
);

DROP POLICY IF EXISTS "Registration documents owner read" ON public.registration_documents;
CREATE POLICY "Registration documents owner read" ON public.registration_documents
FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Registration documents owner write" ON public.registration_documents;
CREATE POLICY "Registration documents owner write" ON public.registration_documents
FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Registration documents admin review" ON public.registration_documents;
CREATE POLICY "Registration documents admin review" ON public.registration_documents
FOR SELECT TO authenticated USING (
  public.is_admin_provinsi(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
);

INSERT INTO public.registration_submissions (user_id, status, submitted_at)
SELECT id,
       CASE
         WHEN registration_status = 'rejected' THEN 'rejected'
         WHEN registration_status = 'approved' THEN 'approved'
         WHEN registration_review_status = 'submitted' THEN 'submitted'
         WHEN registration_review_status = 'changes_required' THEN 'needs_revision'
         ELSE 'draft'
       END,
       registration_review_submitted_at
FROM public.profiles
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.can_approve_registration(_admin_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() = _admin_id
    AND (
      public.is_admin_provinsi(_admin_id)
      OR public.has_role(_admin_id, 'super_admin'::public.app_role)
    );
$$;

DROP POLICY IF EXISTS "Registration documents admin review" ON public.account_registration_documents;
DROP POLICY IF EXISTS "Registration documents admin update" ON public.account_registration_documents;

DROP POLICY IF EXISTS "Account registration owner upload" ON storage.objects;
CREATE POLICY "Account registration owner upload" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'account-registration-documents'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Account registration owner read" ON storage.objects;
CREATE POLICY "Account registration owner read" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'account-registration-documents'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Account registration admin read" ON storage.objects;
CREATE POLICY "Account registration admin read" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'account-registration-documents'
  AND (
    public.is_admin_provinsi(auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  )
);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'account-registration-documents',
  'account-registration-documents',
  false,
  5242880,
  ARRAY['application/pdf', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png'];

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
  v_next_version integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF p_mime_type IS NOT NULL AND p_mime_type NOT IN ('application/pdf', 'image/jpeg', 'image/png') THEN
    RAISE EXCEPTION 'DOCUMENT_FORMAT_NOT_ALLOWED';
  END IF;
  IF p_file_size IS NOT NULL AND p_file_size > 5242880 THEN
    RAISE EXCEPTION 'DOCUMENT_SIZE_LIMIT_EXCEEDED';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;

  IF p_document_type NOT IN ('profile_photo', 'ktp', 'license', 'organizer_assignment', 'club_assignment', 'school_assignment', 'organization_legal_document', 'organization_verification') THEN
    RAISE EXCEPTION 'INVALID_DOCUMENT_TYPE';
  END IF;
  IF p_document_type = 'profile_photo' AND v_profile.requested_role IS NULL THEN
    RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE';
  END IF;
  IF p_document_type = 'license' AND v_profile.requested_role <> 'wasit' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type = 'organizer_assignment' AND v_profile.requested_role <> 'panitia' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type = 'club_assignment' AND v_profile.requested_role <> 'manajer_klub' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type = 'school_assignment' AND v_profile.requested_role <> 'official_sekolah' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;

  INSERT INTO public.registration_submissions (user_id, status)
  VALUES (v_actor, 'draft')
  ON CONFLICT (user_id) DO UPDATE SET status = CASE
    WHEN public.registration_submissions.status IN ('submitted', 'needs_revision') THEN public.registration_submissions.status
    ELSE 'draft'
  END,
  updated_at = now()
  RETURNING id INTO v_submission_id;

  INSERT INTO public.registration_documents (
    submission_id, user_id, document_type, file_name, file_path, file_size, mime_type,
    review_status, revision_reason, reviewed_by, reviewed_at
  ) VALUES (
    v_submission_id, v_actor, p_document_type,
    COALESCE(NULLIF(btrim(coalesce(p_file_name, '')), ''), p_document_type),
    p_file_path, p_file_size, p_mime_type,
    'pending', NULL, NULL, NULL
  )
  ON CONFLICT (user_id, document_type)
  DO UPDATE SET
    submission_id = EXCLUDED.submission_id,
    file_name = EXCLUDED.file_name,
    file_path = EXCLUDED.file_path,
    file_size = EXCLUDED.file_size,
    mime_type = EXCLUDED.mime_type,
    review_status = 'pending',
    revision_reason = NULL,
    reviewed_by = NULL,
    reviewed_at = NULL,
    updated_at = now()
  RETURNING id INTO v_document_id;

  RETURN v_document_id;
END;
$$;
REVOKE ALL ON FUNCTION public.upsert_registration_document(text, text, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_registration_document(text, text, text, text, bigint) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.save_registration_onboarding_payload(p_payload jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  UPDATE public.registration_submissions
  SET payload = coalesce(p_payload, '{}'::jsonb), updated_at = now()
  WHERE user_id = v_actor;
  IF NOT FOUND THEN
    INSERT INTO public.registration_submissions (user_id, status, payload)
    VALUES (v_actor, 'draft', coalesce(p_payload, '{}'::jsonb));
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.save_registration_onboarding_payload(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_registration_onboarding_payload(jsonb) TO authenticated, service_role;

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

  IF v_profile.profile_photo_url IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'profile_photo')
    THEN v_missing := array_append(v_missing, 'PROFILE_PHOTO'); END IF;

  IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'ktp')
    AND v_profile.ktp_photo_url IS NULL THEN v_missing := array_append(v_missing, 'KTP'); END IF;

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
    IF btrim(coalesce(v_payload->>'organization_name', '')) = '' THEN v_missing := array_append(v_missing, 'SCHOOL_NAME'); END IF;
    IF btrim(coalesce(v_payload->>'organization_npsn', '')) = '' THEN v_missing := array_append(v_missing, 'NPSN'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = v_actor AND document_type = 'school_assignment') THEN v_missing := array_append(v_missing, 'SCHOOL_ASSIGNMENT'); END IF;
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
  v_documents jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF v_actor <> _user_id
    AND NOT public.can_approve_registration(v_actor, _user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = _user_id;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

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

  IF v_documents = '[]'::jsonb THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', document_row.id,
      'document_type', document_row.document_type,
      'file_path', document_row.file_path,
      'file_name', document_row.file_name,
      'mime_type', document_row.mime_type,
      'file_size', document_row.file_size,
      'status', document_row.status,
      'review_notes', document_row.review_notes,
      'reviewed_at', document_row.reviewed_at,
      'created_at', document_row.created_at
    ) ORDER BY document_row.created_at DESC), '[]'::jsonb)
    INTO v_documents
    FROM public.account_registration_documents AS document_row
    WHERE document_row.user_id = _user_id;
  END IF;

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
      'registration_review_notes', v_profile.registration_review_notes
    ),
    'documents', v_documents
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_registration_dossier(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_registration_dossier(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.request_registration_changes(_user_id uuid, _reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF btrim(coalesce(_reason, '')) = '' THEN RAISE EXCEPTION 'REGISTRATION_REVIEW_REASON_REQUIRED'; END IF;
  IF NOT public.can_approve_registration(v_actor, _user_id) THEN RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE'; END IF;

  UPDATE public.registration_submissions
  SET status = 'needs_revision', revision_reason = btrim(_reason), reviewed_at = now(), reviewed_by = v_actor, updated_at = now()
  WHERE user_id = _user_id;

  UPDATE public.profiles
  SET registration_status = 'pending',
      registration_review_status = 'changes_required',
      registration_review_notes = btrim(_reason),
      registration_reviewed_by = v_actor,
      registration_reviewed_at = now(),
      updated_at = now()
  WHERE id = _user_id AND registration_status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.request_registration_changes(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_registration_changes(uuid, text) TO authenticated, service_role;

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
      registration_review_status = 'rejected', registration_review_notes = btrim(_reason),
      registration_reviewed_by = v_actor, registration_reviewed_at = now(), updated_at = now()
  WHERE id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_registration(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_registration(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.approve_registration(_user_id uuid, _role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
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

  IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id AND document_type = 'ktp' AND review_status IN ('pending', 'verified'))
    AND NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = _user_id AND document_type = 'ktp' AND status IN ('pending', 'verified'))
    AND v_profile.ktp_photo_url IS NULL THEN RAISE EXCEPTION 'REGISTRATION_KTP_INCOMPLETE'; END IF;

  IF _role = 'wasit' THEN
    IF btrim(coalesce(v_profile.license_level, '')) = '' THEN RAISE EXCEPTION 'REGISTRATION_LICENSE_LEVEL_INCOMPLETE'; END IF;
    IF v_profile.license_expiry IS NULL THEN RAISE EXCEPTION 'REGISTRATION_LICENSE_EXPIRY_INCOMPLETE'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id AND document_type = 'license' AND review_status IN ('pending', 'verified'))
      AND NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = _user_id AND document_type = 'license' AND status IN ('pending', 'verified'))
      AND v_profile.license_photo_url IS NULL THEN RAISE EXCEPTION 'REGISTRATION_REFERREE_DOCUMENTS_INCOMPLETE'; END IF;
  ELSIF _role = 'panitia' THEN
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id AND document_type = 'organizer_assignment' AND review_status IN ('pending', 'verified')) THEN RAISE EXCEPTION 'REGISTRATION_ORGANIZER_DOCUMENTS_INCOMPLETE'; END IF;
  ELSIF _role = 'manajer_klub' THEN
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id AND document_type = 'club_assignment' AND review_status IN ('pending', 'verified')) THEN RAISE EXCEPTION 'REGISTRATION_CLUB_DOCUMENTS_INCOMPLETE'; END IF;
  ELSIF _role = 'official_sekolah' THEN
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id AND document_type = 'school_assignment' AND review_status IN ('pending', 'verified')) THEN RAISE EXCEPTION 'REGISTRATION_SCHOOL_DOCUMENTS_INCOMPLETE'; END IF;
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
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role::public.app_role) THEN
    INSERT INTO public.user_roles (user_id, email, role)
    VALUES (_user_id, v_profile.email, _role::public.app_role);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_registration(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_registration(uuid, text) TO authenticated, service_role;

COMMIT;

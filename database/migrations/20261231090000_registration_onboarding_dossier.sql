BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS registration_review_status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS registration_review_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS registration_review_notes text,
  ADD COLUMN IF NOT EXISTS registration_reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS registration_reviewed_at timestamptz;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_registration_review_status_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_registration_review_status_check
      CHECK (registration_review_status IN ('draft', 'submitted', 'under_review', 'changes_required', 'approved', 'rejected'));
  END IF;
END;
$preflight$;

UPDATE public.profiles
SET registration_review_status = CASE
      WHEN registration_status = 'rejected' THEN 'rejected'
      WHEN registration_status = 'approved' THEN 'approved'
      WHEN coalesce(is_profile_complete, false) THEN 'submitted'
      ELSE 'draft'
    END,
    registration_review_submitted_at = CASE
      WHEN registration_status IN ('approved', 'rejected') OR coalesce(is_profile_complete, false) THEN coalesce(registration_review_submitted_at, created_at)
      ELSE NULL
    END
WHERE registration_review_status = 'draft'
  OR registration_status IN ('approved', 'rejected');

CREATE TABLE IF NOT EXISTS public.account_registration_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  file_path text NOT NULL,
  file_name text,
  mime_type text,
  file_size bigint,
  status text NOT NULL DEFAULT 'pending',
  review_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_registration_documents_status_check
    CHECK (status IN ('pending', 'verified', 'rejected')),
  CONSTRAINT account_registration_documents_type_check
    CHECK (document_type IN ('ktp', 'license', 'profile_photo', 'organizer_assignment', 'club_assignment', 'school_assignment', 'organization_legal_document', 'organization_verification'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_account_registration_documents_active
  ON public.account_registration_documents (user_id, document_type, version);
CREATE INDEX IF NOT EXISTS idx_account_registration_documents_review
  ON public.account_registration_documents (status, created_at);

ALTER TABLE public.account_registration_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_registration_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.account_registration_documents TO authenticated;

DROP POLICY IF EXISTS "Registration documents owner read" ON public.account_registration_documents;
CREATE POLICY "Registration documents owner read"
ON public.account_registration_documents FOR SELECT TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Registration documents owner insert" ON public.account_registration_documents;
CREATE POLICY "Registration documents owner insert"
ON public.account_registration_documents FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND status = 'pending'
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
);

DROP POLICY IF EXISTS "Registration documents owner update pending" ON public.account_registration_documents;
CREATE POLICY "Registration documents owner update pending"
ON public.account_registration_documents FOR UPDATE TO authenticated
USING (user_id = auth.uid() AND status = 'pending')
WITH CHECK (user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "Registration documents admin review" ON public.account_registration_documents;
CREATE POLICY "Registration documents admin review"
ON public.account_registration_documents FOR SELECT TO authenticated
USING (
  public.is_admin_provinsi(auth.uid())
  OR (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1 FROM public.profiles applicant
      WHERE applicant.id = account_registration_documents.user_id
        AND applicant.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
    )
  )
);

DROP POLICY IF EXISTS "Registration documents admin update" ON public.account_registration_documents;
CREATE POLICY "Registration documents admin update"
ON public.account_registration_documents FOR UPDATE TO authenticated
USING (
  public.is_admin_provinsi(auth.uid())
  OR (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1 FROM public.profiles applicant
      WHERE applicant.id = account_registration_documents.user_id
        AND applicant.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
    )
  )
)
WITH CHECK (
  status IN ('pending', 'verified', 'rejected')
  AND (
    public.is_admin_provinsi(auth.uid())
    OR (
      public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.profiles applicant
        WHERE applicant.id = account_registration_documents.user_id
          AND applicant.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
      )
    )
  )
);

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
  IF NOT public.can_approve_registration(v_actor, _user_id) THEN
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
    'status', document_row.status,
    'review_notes', document_row.review_notes,
    'reviewed_at', document_row.reviewed_at,
    'version', document_row.version,
    'created_at', document_row.created_at
  ) ORDER BY document_row.created_at DESC), '[]'::jsonb)
  INTO v_documents
  FROM public.account_registration_documents AS document_row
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
  v_next_version integer;
  v_document_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF p_document_type NOT IN ('ktp', 'license', 'profile_photo', 'organizer_assignment', 'club_assignment', 'school_assignment', 'organization_legal_document', 'organization_verification') THEN
    RAISE EXCEPTION 'INVALID_DOCUMENT_TYPE';
  END IF;
  IF btrim(coalesce(p_file_path, '')) = '' THEN RAISE EXCEPTION 'DOCUMENT_PATH_REQUIRED'; END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;

  IF p_document_type = 'license' AND v_profile.requested_role <> 'wasit' THEN
    RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE';
  END IF;
  IF p_document_type = 'organizer_assignment' AND v_profile.requested_role <> 'panitia' THEN
    RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE';
  END IF;
  IF p_document_type = 'club_assignment' AND v_profile.requested_role <> 'manajer_klub' THEN
    RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE';
  END IF;
  IF p_document_type = 'school_assignment' AND v_profile.requested_role <> 'official_sekolah' THEN
    RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE';
  END IF;

  SELECT coalesce(max(document_row.version), 0) + 1
  INTO v_next_version
  FROM public.account_registration_documents AS document_row
  WHERE document_row.user_id = v_actor AND document_row.document_type = p_document_type;

  INSERT INTO public.account_registration_documents (
    user_id, document_type, file_path, file_name, mime_type, file_size,
    status, review_notes, reviewed_by, reviewed_at, version
  ) VALUES (
    v_actor, p_document_type, p_file_path, NULLIF(btrim(coalesce(p_file_name, '')), ''),
    NULLIF(btrim(coalesce(p_mime_type, '')), ''), p_file_size,
    'pending', NULL, NULL, NULL, v_next_version
  )
  RETURNING id INTO v_document_id;
  RETURN v_document_id;
END;
$$;
REVOKE ALL ON FUNCTION public.upsert_registration_document(text, text, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_registration_document(text, text, text, text, bigint) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.submit_registration_review()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_missing text[] := '{}';
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor FOR UPDATE;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;

  IF btrim(coalesce(v_profile.full_name, '')) = ''
    OR v_profile.birth_date IS NULL
    OR v_profile.kabupaten_kota_id IS NULL
    OR coalesce(v_profile.is_profile_complete, false) = false THEN
    v_missing := array_append(v_missing, 'PROFILE_DATA');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.account_registration_documents
    WHERE user_id = v_actor AND document_type = 'ktp' AND status = 'pending'
  ) AND v_profile.ktp_photo_url IS NULL THEN
    v_missing := array_append(v_missing, 'KTP');
  END IF;

  IF v_profile.requested_role = 'wasit' THEN
    IF btrim(coalesce(v_profile.license_level, '')) = '' THEN
      v_missing := array_append(v_missing, 'LICENSE_LEVEL');
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.account_registration_documents
      WHERE user_id = v_actor AND document_type = 'license' AND status = 'pending'
    ) AND v_profile.license_photo_url IS NULL THEN
      v_missing := array_append(v_missing, 'LICENSE_DOCUMENT');
    END IF;
  ELSIF v_profile.requested_role = 'panitia' THEN
    IF NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = v_actor AND document_type = 'organizer_assignment' AND status = 'pending') THEN
      v_missing := array_append(v_missing, 'ORGANIZER_ASSIGNMENT');
    END IF;
  ELSIF v_profile.requested_role = 'manajer_klub' THEN
    IF NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = v_actor AND document_type = 'club_assignment' AND status = 'pending') THEN
      v_missing := array_append(v_missing, 'CLUB_ASSIGNMENT');
    END IF;
  ELSIF v_profile.requested_role = 'official_sekolah' THEN
    IF NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = v_actor AND document_type = 'school_assignment' AND status = 'pending') THEN
      v_missing := array_append(v_missing, 'SCHOOL_ASSIGNMENT');
    END IF;
  ELSE
    v_missing := array_append(v_missing, 'REQUESTED_ROLE');
  END IF;

  IF array_length(v_missing, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'INCOMPLETE_REGISTRATION:%', array_to_string(v_missing, ',');
  END IF;

  UPDATE public.profiles
  SET registration_review_status = 'submitted',
      registration_review_submitted_at = now(),
      registration_review_notes = NULL,
      registration_reviewed_by = NULL,
      registration_reviewed_at = NULL,
      updated_at = now()
  WHERE id = v_actor;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_registration_review() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_registration_review() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.approve_registration(_user_id uuid, _role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_email text;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF _role NOT IN ('wasit', 'panitia', 'manajer_klub', 'official_sekolah') THEN
    RAISE EXCEPTION 'INVALID_ROLE: %', _role;
  END IF;
  IF NOT public.can_approve_registration(v_actor, _user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;
  IF v_profile.registration_review_status IS DISTINCT FROM 'submitted' THEN
    RAISE EXCEPTION 'REGISTRATION_NOT_SUBMITTED_FOR_REVIEW';
  END IF;
  IF coalesce(v_profile.is_profile_complete, false) = false THEN
    RAISE EXCEPTION 'REGISTRATION_PROFILE_INCOMPLETE';
  END IF;

  IF _role = 'wasit' THEN
    IF btrim(coalesce(v_profile.license_level, '')) = ''
      OR NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = _user_id AND document_type = 'license' AND status IN ('pending', 'verified'))
      AND v_profile.license_photo_url IS NULL THEN
      RAISE EXCEPTION 'REGISTRATION_REFERREE_DOCUMENTS_INCOMPLETE';
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = _user_id AND document_type = 'ktp' AND status IN ('pending', 'verified'))
    AND v_profile.ktp_photo_url IS NULL THEN
    RAISE EXCEPTION 'REGISTRATION_KTP_INCOMPLETE';
  END IF;

  IF _role = 'panitia' AND NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = _user_id AND document_type = 'organizer_assignment' AND status IN ('pending', 'verified')) THEN
    RAISE EXCEPTION 'REGISTRATION_ORGANIZER_DOCUMENTS_INCOMPLETE';
  END IF;
  IF _role = 'manajer_klub' AND NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = _user_id AND document_type = 'club_assignment' AND status IN ('pending', 'verified')) THEN
    RAISE EXCEPTION 'REGISTRATION_CLUB_DOCUMENTS_INCOMPLETE';
  END IF;
  IF _role = 'official_sekolah' AND NOT EXISTS (SELECT 1 FROM public.account_registration_documents WHERE user_id = _user_id AND document_type = 'school_assignment' AND status IN ('pending', 'verified')) THEN
    RAISE EXCEPTION 'REGISTRATION_SCHOOL_DOCUMENTS_INCOMPLETE';
  END IF;

  v_email := v_profile.email;
  UPDATE public.profiles
  SET registration_status = 'approved',
      requested_role = _role,
      rejected_reason = NULL,
      approved_at = now(),
      approved_by = v_actor,
      registration_review_status = 'approved',
      registration_review_notes = NULL,
      registration_reviewed_by = v_actor,
      registration_reviewed_at = now(),
      updated_at = now()
  WHERE id = _user_id;

  DELETE FROM public.user_roles WHERE user_id = _user_id AND role IS NULL;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role::public.app_role) THEN
    INSERT INTO public.user_roles (user_id, email, role) VALUES (_user_id, v_email, _role::public.app_role);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_registration(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_registration(uuid, text) TO authenticated, service_role;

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
  IF NOT public.can_approve_registration(v_actor, _user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE';
  END IF;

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
  IF NOT public.can_approve_registration(v_actor, _user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE';
  END IF;
  UPDATE public.profiles
  SET registration_status = 'rejected',
      rejected_reason = NULLIF(btrim(coalesce(_reason, '')), ''),
      approved_at = now(),
      approved_by = v_actor,
      registration_review_status = 'rejected',
      registration_review_notes = NULLIF(btrim(coalesce(_reason, '')), ''),
      registration_reviewed_by = v_actor,
      registration_reviewed_at = now(),
      updated_at = now()
  WHERE id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_registration(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_registration(uuid, text) TO authenticated, service_role;

COMMIT;

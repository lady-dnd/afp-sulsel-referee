BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.registration_submissions') IS NULL
    OR to_regclass('public.registration_documents') IS NULL
    OR to_regclass('public.affiliation_requests') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regclass('public.tournament_official_directory') IS NULL
    OR to_regclass('public.organization_official_affiliations') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: coach/player registration dependencies are missing';
  END IF;
  IF to_regtype('public.app_role') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: app-role or approval authorization dependencies are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'players'
      AND column_name IN ('user_id', 'nik', 'full_name', 'date_of_birth', 'registered_school_id')
    GROUP BY table_schema, table_name
    HAVING count(*) = 5
  ) THEN
    RAISE EXCEPTION 'Preflight failed: player identity/link columns are incomplete';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_enum enum_row
    JOIN pg_catalog.pg_type type_row ON type_row.oid = enum_row.enumtypid
    JOIN pg_catalog.pg_namespace namespace_row ON namespace_row.oid = type_row.typnamespace
    WHERE namespace_row.nspname = 'public' AND type_row.typname = 'app_role'
    GROUP BY namespace_row.nspname, type_row.typname
    HAVING count(*) FILTER (WHERE enum_row.enumlabel IN ('pelatih', 'pemantau', 'pemain')) = 3
  ) THEN
    RAISE EXCEPTION 'Preflight failed: coach/player app roles are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.registration_documents'::regclass
      AND conname = 'registration_documents_type_check'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%coach_recommendation%'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%player_identity%'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: role-specific document types are not enabled';
  END IF;
END;
$preflight$;

REVOKE INSERT, UPDATE ON TABLE public.registration_submissions FROM authenticated;
REVOKE INSERT, UPDATE ON TABLE public.registration_documents FROM authenticated;

CREATE OR REPLACE FUNCTION public.can_approve_registration(_admin_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() = _admin_id
    AND EXISTS (SELECT 1 FROM public.profiles target WHERE target.id = _user_id)
    AND CASE
      WHEN (SELECT target.requested_role FROM public.profiles target WHERE target.id = _user_id) = 'pemantau'
        THEN public.is_admin_provinsi(_admin_id)
          OR public.has_role(_admin_id, 'super_admin'::public.app_role)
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

CREATE OR REPLACE FUNCTION public.enforce_coach_player_registration_nik()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_role text;
  v_nik text;
BEGIN
  IF NEW.status = 'submitted' AND OLD.status IS DISTINCT FROM 'submitted' THEN
    SELECT profile_row.requested_role INTO v_requested_role
    FROM public.profiles profile_row
    WHERE profile_row.id = NEW.user_id;
    v_nik := btrim(coalesce(NEW.payload->>'nik', ''));
    IF v_requested_role = 'pelatih' AND v_nik !~ '^[0-9]{16}$' THEN
      RAISE EXCEPTION 'INCOMPLETE_REGISTRATION:COACH_NIK';
    ELSIF v_requested_role = 'pemain' AND v_nik !~ '^[0-9]{16}$' THEN
      RAISE EXCEPTION 'INCOMPLETE_REGISTRATION:PLAYER_NIK';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_coach_player_registration_nik() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS registration_submissions_require_coach_player_nik ON public.registration_submissions;
CREATE TRIGGER registration_submissions_require_coach_player_nik
BEFORE UPDATE OF status ON public.registration_submissions
FOR EACH ROW EXECUTE FUNCTION public.enforce_coach_player_registration_nik();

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
  IF p_mime_type IS NOT NULL AND p_mime_type NOT IN ('application/pdf', 'image/jpeg', 'image/png') THEN
    RAISE EXCEPTION 'DOCUMENT_FORMAT_NOT_ALLOWED';
  END IF;
  IF p_file_size IS NOT NULL AND p_file_size > 5242880 THEN
    RAISE EXCEPTION 'DOCUMENT_SIZE_LIMIT_EXCEEDED';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor;
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;
  IF v_profile.registration_status <> 'pending' THEN RAISE EXCEPTION 'REGISTRATION_NOT_PENDING'; END IF;
  IF p_document_type NOT IN (
    'profile_photo', 'ktp', 'license', 'organizer_assignment', 'club_assignment', 'school_assignment',
    'organization_legal_document', 'organization_verification', 'coach_license', 'coach_recommendation',
    'observer_assignment', 'birth_certificate', 'coach_profile', 'observer_profile', 'player_identity'
  ) THEN
    RAISE EXCEPTION 'INVALID_DOCUMENT_TYPE';
  END IF;
  IF p_document_type = 'license' AND v_profile.requested_role <> 'wasit' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type = 'organizer_assignment' AND v_profile.requested_role <> 'panitia' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type = 'club_assignment' AND v_profile.requested_role <> 'manajer_klub' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type = 'school_assignment' AND v_profile.requested_role <> 'official_sekolah' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type IN ('coach_license', 'coach_recommendation', 'coach_profile')
    AND v_profile.requested_role <> 'pelatih' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type = 'observer_assignment' AND v_profile.requested_role <> 'pemantau' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;
  IF p_document_type IN ('birth_certificate', 'player_identity')
    AND v_profile.requested_role <> 'pemain' THEN RAISE EXCEPTION 'DOCUMENT_NOT_ALLOWED_FOR_ROLE'; END IF;

  INSERT INTO public.registration_submissions (user_id, status)
  VALUES (v_actor, 'draft')
  ON CONFLICT (user_id) DO UPDATE SET
    status = CASE WHEN public.registration_submissions.status IN ('submitted', 'needs_revision')
      THEN public.registration_submissions.status ELSE 'draft' END,
    updated_at = now()
  RETURNING id INTO v_submission_id;

  INSERT INTO public.registration_documents (
    submission_id, user_id, document_type, file_name, file_path, file_size, mime_type,
    review_status, revision_reason, reviewed_by, reviewed_at
  ) VALUES (
    v_submission_id, v_actor, p_document_type,
    coalesce(nullif(btrim(coalesce(p_file_name, '')), ''), p_document_type),
    p_file_path, p_file_size, p_mime_type, 'pending', NULL, NULL, NULL
  )
  ON CONFLICT (user_id, document_type) DO UPDATE SET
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
  v_official_id uuid;
  v_official_user_id uuid;
  v_phone text;
  v_nik text;
  v_has_coach_credential boolean;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF _role NOT IN ('wasit', 'panitia', 'manajer_klub', 'official_sekolah', 'pelatih', 'pemantau', 'pemain') THEN
    RAISE EXCEPTION 'INVALID_ROLE';
  END IF;
  IF _role = 'pemantau' AND NOT (
    public.is_admin_provinsi(v_actor) OR public.has_role(v_actor, 'super_admin'::public.app_role)
  ) THEN RAISE EXCEPTION 'FORBIDDEN_OBSERVER_APPROVAL'; END IF;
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
  IF NOT coalesce(v_profile.is_profile_complete, false) THEN RAISE EXCEPTION 'REGISTRATION_PROFILE_INCOMPLETE'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.registration_documents
    WHERE user_id = _user_id AND document_type = 'ktp' AND review_status IN ('pending', 'verified')
  ) AND v_profile.ktp_photo_url IS NULL THEN RAISE EXCEPTION 'REGISTRATION_KTP_INCOMPLETE'; END IF;

  SELECT * INTO v_submission FROM public.registration_submissions WHERE user_id = _user_id;
  v_nik := btrim(coalesce(v_submission.payload->>'nik', ''));

  IF _role = 'wasit' THEN
    IF btrim(coalesce(v_profile.license_level, '')) = '' THEN RAISE EXCEPTION 'REGISTRATION_LICENSE_LEVEL_INCOMPLETE'; END IF;
    IF v_profile.license_expiry IS NULL THEN RAISE EXCEPTION 'REGISTRATION_LICENSE_EXPIRY_INCOMPLETE'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = _user_id AND document_type = 'license' AND review_status IN ('pending', 'verified')
    ) AND v_profile.license_photo_url IS NULL THEN RAISE EXCEPTION 'REGISTRATION_LICENSE_DOCUMENT_INCOMPLETE'; END IF;
  ELSIF _role = 'panitia' THEN
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id
      AND document_type = 'organizer_assignment' AND review_status IN ('pending', 'verified')) THEN
      RAISE EXCEPTION 'REGISTRATION_ORGANIZER_DOCUMENTS_INCOMPLETE';
    END IF;
  ELSIF _role = 'manajer_klub' THEN
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id
      AND document_type = 'club_assignment' AND review_status IN ('pending', 'verified')) THEN
      RAISE EXCEPTION 'REGISTRATION_CLUB_DOCUMENTS_INCOMPLETE';
    END IF;
  ELSIF _role = 'official_sekolah' THEN
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id
      AND document_type = 'school_assignment' AND review_status IN ('pending', 'verified')) THEN
      RAISE EXCEPTION 'REGISTRATION_SCHOOL_DOCUMENTS_INCOMPLETE';
    END IF;
    v_school_name := nullif(btrim(coalesce(v_submission.payload->>'organization_name', '')), '');
    v_school_npsn := nullif(btrim(coalesce(v_submission.payload->>'organization_npsn', '')), '');
    IF v_school_name IS NULL OR v_school_npsn IS NULL OR v_school_npsn !~ '^\d{8}$' THEN
      RAISE EXCEPTION 'REGISTRATION_SCHOOL_PROFILE_INCOMPLETE';
    END IF;
  ELSIF _role = 'pelatih' THEN
    IF v_nik !~ '^[0-9]{16}$' THEN RAISE EXCEPTION 'REGISTRATION_COACH_NIK_INCOMPLETE'; END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.registration_documents
      WHERE user_id = _user_id AND document_type IN ('coach_license', 'coach_recommendation')
        AND review_status IN ('pending', 'verified')
    ) INTO v_has_coach_credential;
    IF NOT v_has_coach_credential
      AND nullif(btrim(v_submission.payload->>'coach_license_number'), '') IS NULL
      AND nullif(btrim(v_submission.payload->>'coach_license_level'), '') IS NULL THEN
      RAISE EXCEPTION 'REGISTRATION_COACH_CREDENTIAL_INCOMPLETE';
    END IF;
  ELSIF _role = 'pemantau' THEN
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id
      AND document_type = 'observer_assignment' AND review_status IN ('pending', 'verified'))
      AND btrim(coalesce(v_submission.payload->>'observer_experience', '')) = '' THEN
      RAISE EXCEPTION 'REGISTRATION_OBSERVER_ASSIGNMENT_INCOMPLETE';
    END IF;
  ELSIF _role = 'pemain' THEN
    IF v_nik !~ '^[0-9]{16}$' THEN RAISE EXCEPTION 'REGISTRATION_PLAYER_NIK_INCOMPLETE'; END IF;
    IF btrim(coalesce(v_submission.payload->>'birth_place', '')) = '' THEN RAISE EXCEPTION 'REGISTRATION_PLAYER_BIRTH_PLACE_INCOMPLETE'; END IF;
    IF btrim(coalesce(v_submission.payload->>'primary_position', '')) = '' THEN RAISE EXCEPTION 'REGISTRATION_PRIMARY_POSITION_INCOMPLETE'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.registration_documents WHERE user_id = _user_id
      AND document_type IN ('ktp', 'birth_certificate', 'player_identity') AND review_status IN ('pending', 'verified')) THEN
      RAISE EXCEPTION 'REGISTRATION_PLAYER_IDENTITY_DOCUMENT_INCOMPLETE';
    END IF;
  END IF;

  IF _role = 'pelatih' THEN
    SELECT account_registration_contacts.whatsapp_number INTO v_phone
    FROM public.account_registration_contacts WHERE user_id = _user_id;
    SELECT official.id, official.user_id INTO v_official_id, v_official_user_id
    FROM public.tournament_official_directory official
    WHERE official.nik = v_nik FOR UPDATE;
    IF v_official_id IS NOT NULL THEN
      IF v_official_user_id IS NOT NULL AND v_official_user_id IS DISTINCT FROM _user_id THEN
        RAISE EXCEPTION 'COACH_RECORD_LINKED_TO_ANOTHER_ACCOUNT';
      END IF;
      UPDATE public.tournament_official_directory
      SET user_id = _user_id,
          full_name = coalesce(nullif(btrim(v_profile.full_name), ''), full_name),
          license_type = coalesce(nullif(v_submission.payload->>'coach_license_level', ''), license_type),
          license_number = coalesce(nullif(v_submission.payload->>'coach_license_number', ''), license_number),
          is_active = true,
          updated_at = now()
      WHERE id = v_official_id;
    ELSE
      INSERT INTO public.tournament_official_directory (
        nik, full_name, phone, license_type, license_number, is_active, created_by, user_id
      ) VALUES (
        v_nik,
        coalesce(nullif(btrim(v_profile.full_name), ''), v_profile.email),
        coalesce(nullif(v_phone, ''), '628000000000'),
        coalesce(nullif(v_submission.payload->>'coach_license_level', ''), 'Belum Berlisensi'),
        nullif(v_submission.payload->>'coach_license_number', ''),
        true, _user_id, _user_id
      ) RETURNING id INTO v_official_id;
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
  INSERT INTO public.user_roles (user_id, email, role)
  VALUES (_user_id, v_profile.email, _role::public.app_role)
  ON CONFLICT (user_id, role) DO UPDATE SET email = EXCLUDED.email;

  IF _role = 'official_sekolah' THEN
    SELECT id INTO v_school_id FROM public.schools WHERE npsn = v_school_npsn;
    IF v_school_id IS NULL THEN
      INSERT INTO public.schools (name, npsn, kabupaten_kota_id, owner_user_id, is_verified)
      VALUES (v_school_name, v_school_npsn, v_profile.kabupaten_kota_id, _user_id, false)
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

CREATE OR REPLACE FUNCTION player_private.enforce_player_identity_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := (SELECT auth.uid());
  is_province_admin boolean;
  is_region_admin boolean;
  is_active_uploader boolean;
  identity_changed boolean;
  review_state_changed boolean;
BEGIN
  IF actor_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501'; END IF;

  is_province_admin := public.is_admin_provinsi(actor_id);
  is_region_admin := public.has_role(actor_id, 'admin_kab_kota'::public.app_role)
    AND NEW.kabupaten_kota_id = public.get_user_kabupaten_kota(actor_id);
  is_active_uploader := public.has_role(actor_id, 'panitia'::public.app_role)
    OR (
      public.has_role(actor_id, 'manajer_klub'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.club_managers manager
        JOIN public.clubs club ON club.id = manager.club_id
        WHERE manager.user_id = actor_id AND manager.is_active
          AND (club.owner_user_id = actor_id OR manager.club_id = NEW.registered_club_id)
      )
    )
    OR (
      public.has_role(actor_id, 'official_sekolah'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.school_managers manager
        JOIN public.schools school ON school.id = manager.school_id
        WHERE manager.user_id = actor_id AND manager.is_active
          AND (school.owner_user_id = actor_id OR manager.school_id = NEW.registered_school_id)
      )
    );

  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by IS DISTINCT FROM actor_id OR NEW.verification_status <> 'pending'
      OR NEW.is_verified OR NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL
      OR NEW.identity_locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Player registration must start as pending and owned by the caller' USING ERRCODE = '42501';
    END IF;
    IF NOT is_active_uploader THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    IF OLD.user_id IS NOT NULL OR NEW.user_id IS NULL
      OR (pg_catalog.to_jsonb(NEW) - 'user_id' - 'updated_at')
        IS DISTINCT FROM (pg_catalog.to_jsonb(OLD) - 'user_id' - 'updated_at') THEN
      RAISE EXCEPTION 'Player account links can only be added to an unchanged roster record' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.profiles profile_row
      JOIN public.registration_submissions submission_row ON submission_row.user_id = profile_row.id
      WHERE profile_row.id = NEW.user_id
        AND profile_row.registration_status = 'approved'
        AND profile_row.requested_role = 'pemain'
        AND profile_row.birth_date = NEW.date_of_birth
        AND pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(profile_row.full_name), '[[:space:]]+', ' ', 'g'))
          = pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(NEW.full_name), '[[:space:]]+', ' ', 'g'))
        AND pg_catalog.btrim(coalesce(submission_row.payload->>'nik', '')) = NEW.nik
    ) THEN
      RAISE EXCEPTION 'PLAYER_ACCOUNT_IDENTITY_MISMATCH' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.affiliation_requests request_row
      WHERE request_row.subject_user_id = NEW.user_id
        AND request_row.subject_type = 'player'
        AND request_row.status = 'accepted'
        AND request_row.reviewed_by = actor_id
    ) THEN
      RAISE EXCEPTION 'PLAYER_ACCOUNT_LINK_REQUIRES_ACCEPTED_AFFILIATION' USING ERRCODE = '42501';
    END IF;
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
  END IF;

  IF NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.player_id_number IS DISTINCT FROM OLD.player_id_number
    OR NEW.barcode_value IS DISTINCT FROM OLD.barcode_value
    OR NEW.registered_school_id IS DISTINCT FROM OLD.registered_school_id
    OR NEW.registered_club_id IS DISTINCT FROM OLD.registered_club_id THEN
    RAISE EXCEPTION 'Player ownership and registration identifiers are immutable' USING ERRCODE = '42501';
  END IF;

  identity_changed := NEW.nik IS DISTINCT FROM OLD.nik
    OR NEW.full_name IS DISTINCT FROM OLD.full_name
    OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
    OR NEW.birth_place IS DISTINCT FROM OLD.birth_place;
  IF (OLD.is_verified OR OLD.identity_locked_at IS NOT NULL) AND identity_changed AND NOT is_province_admin THEN
    RAISE EXCEPTION 'Verified player identity fields are locked' USING ERRCODE = '42501';
  END IF;

  review_state_changed := NEW.is_verified IS DISTINCT FROM OLD.is_verified
    OR NEW.verification_status IS DISTINCT FROM OLD.verification_status;
  IF NOT is_province_admin THEN
    IF is_region_admin THEN
      IF NEW.kabupaten_kota_id IS DISTINCT FROM OLD.kabupaten_kota_id
        OR NEW.nik IS DISTINCT FROM OLD.nik OR NEW.nisn IS DISTINCT FROM OLD.nisn
        OR NEW.full_name IS DISTINCT FROM OLD.full_name OR NEW.nickname IS DISTINCT FROM OLD.nickname
        OR NEW.gender IS DISTINCT FROM OLD.gender OR NEW.birth_place IS DISTINCT FROM OLD.birth_place
        OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth OR NEW.blood_type IS DISTINCT FROM OLD.blood_type
        OR NEW.height_cm IS DISTINCT FROM OLD.height_cm OR NEW.weight_kg IS DISTINCT FROM OLD.weight_kg
        OR NEW.dominant_foot IS DISTINCT FROM OLD.dominant_foot
        OR NEW.primary_position IS DISTINCT FROM OLD.primary_position OR NEW.photo_url IS DISTINCT FROM OLD.photo_url THEN
        RAISE EXCEPTION 'Regional administrators may only review player verification status' USING ERRCODE = '42501';
      END IF;
    ELSIF is_active_uploader THEN
      IF review_state_changed OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
        OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
        OR NEW.identity_locked_at IS DISTINCT FROM OLD.identity_locked_at
        OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
        RAISE EXCEPTION 'Organization managers cannot change player verification state' USING ERRCODE = '42501';
      END IF;
    ELSE
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF review_state_changed THEN
    IF NOT (is_province_admin OR is_region_admin) THEN
      RAISE EXCEPTION 'Only regional or provincial administrators may review players' USING ERRCODE = '42501';
    END IF;
    IF NEW.verification_status = 'verified' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.player_verification_documents document_row
        WHERE document_row.player_id = OLD.id
          AND document_row.document_type = 'akta_kelahiran'::public.player_document_type
          AND document_row.is_valid IS TRUE
      ) OR NOT EXISTS (
        SELECT 1 FROM public.player_verification_documents document_row
        WHERE document_row.player_id = OLD.id
          AND document_row.document_type IN ('kartu_keluarga'::public.player_document_type, 'kia'::public.player_document_type)
          AND document_row.is_valid IS TRUE
      ) THEN RAISE EXCEPTION 'Required player documents are missing' USING ERRCODE = '23514'; END IF;
      NEW.is_verified := true;
      NEW.verified_by := actor_id;
      NEW.verified_at := pg_catalog.now();
      NEW.identity_locked_at := coalesce(OLD.identity_locked_at, pg_catalog.now());
      NEW.rejection_reason := NULL;
    ELSE
      NEW.is_verified := false;
      NEW.verified_by := actor_id;
      NEW.verified_at := pg_catalog.now();
      IF NEW.verification_status = 'rejected' AND pg_catalog.btrim(coalesce(NEW.rejection_reason, '')) = '' THEN
        RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSIF NEW.verified_by IS DISTINCT FROM OLD.verified_by
    OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
    OR NEW.identity_locked_at IS DISTINCT FROM OLD.identity_locked_at THEN
    IF NOT is_province_admin THEN
      RAISE EXCEPTION 'Verification audit fields are managed by the database' USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION player_private.enforce_player_identity_rules() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.respond_affiliation_request_rpc(p_request_id uuid, p_decision text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_request public.affiliation_requests%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_submission public.registration_submissions%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_player_id uuid;
  v_official_id uuid;
  v_nik text;
  v_allowed boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF p_decision NOT IN ('accepted', 'rejected', 'cancelled') THEN RAISE EXCEPTION 'INVALID_AFFILIATION_DECISION'; END IF;
  SELECT * INTO v_request FROM public.affiliation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'AFFILIATION_REQUEST_NOT_FOUND'; END IF;
  IF v_request.status IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'AFFILIATION_REQUEST_NOT_PENDING'; END IF;

  IF p_decision = 'cancelled' THEN
    v_allowed := v_request.created_by = v_actor;
  ELSIF v_request.initiated_by = 'subject' THEN
    v_allowed := (
      v_request.organization_type = 'club' AND EXISTS (
        SELECT 1 FROM public.club_managers manager_row
        WHERE manager_row.club_id = v_request.club_id AND manager_row.user_id = v_actor AND manager_row.is_active
      )
    ) OR (
      v_request.organization_type = 'school' AND EXISTS (
        SELECT 1 FROM public.school_managers manager_row
        WHERE manager_row.school_id = v_request.school_id AND manager_row.user_id = v_actor AND manager_row.is_active
      )
    ) OR public.is_admin_provinsi(v_actor);
  ELSE
    v_allowed := v_request.subject_user_id = v_actor;
  END IF;
  IF NOT v_allowed THEN RAISE EXCEPTION 'FORBIDDEN_AFFILIATION_RESPONSE'; END IF;

  UPDATE public.affiliation_requests
  SET status = p_decision, reviewed_by = v_actor, reviewed_at = now(), updated_at = now()
  WHERE id = p_request_id;

  IF p_decision = 'accepted' AND v_request.subject_type = 'coach' THEN
    SELECT official.id INTO v_official_id
    FROM public.tournament_official_directory official
    WHERE official.user_id = v_request.subject_user_id
    FOR UPDATE;
    IF v_official_id IS NULL THEN RAISE EXCEPTION 'COACH_DIRECTORY_RECORD_NOT_FOUND'; END IF;
    IF v_request.organization_type = 'club' THEN
      INSERT INTO public.organization_official_affiliations (official_id, club_id, role, is_active)
      VALUES (v_official_id, v_request.club_id, 'HEAD_COACH', true)
      ON CONFLICT DO NOTHING;
    ELSE
      INSERT INTO public.organization_official_affiliations (official_id, school_id, role, is_active)
      VALUES (v_official_id, v_request.school_id, 'HEAD_COACH', true)
      ON CONFLICT DO NOTHING;
    END IF;
  ELSIF p_decision = 'accepted' AND v_request.subject_type = 'player' THEN
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_request.subject_user_id;
    SELECT * INTO v_submission FROM public.registration_submissions WHERE user_id = v_request.subject_user_id;
    v_nik := btrim(coalesce(v_submission.payload->>'nik', ''));
    IF v_nik !~ '^[0-9]{16}$' THEN RAISE EXCEPTION 'PLAYER_REGISTRATION_NIK_INCOMPLETE'; END IF;

    SELECT * INTO v_player FROM public.players player_row WHERE player_row.nik = v_nik FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'PLAYER_RECORD_NOT_FOUND_FOR_AFFILIATION'; END IF;
    IF v_player.user_id IS NOT NULL AND v_player.user_id IS DISTINCT FROM v_request.subject_user_id THEN
      RAISE EXCEPTION 'PLAYER_RECORD_LINKED_TO_ANOTHER_ACCOUNT';
    END IF;
    IF v_profile.birth_date IS DISTINCT FROM v_player.date_of_birth
      OR lower(regexp_replace(btrim(v_profile.full_name), '[[:space:]]+', ' ', 'g'))
        IS DISTINCT FROM lower(regexp_replace(btrim(v_player.full_name), '[[:space:]]+', ' ', 'g')) THEN
      RAISE EXCEPTION 'PLAYER_RECORD_IDENTITY_MISMATCH';
    END IF;
    IF v_request.organization_type = 'school'
      AND v_player.registered_school_id IS DISTINCT FROM v_request.school_id THEN
      RAISE EXCEPTION 'PLAYER_RECORD_NOT_REGISTERED_WITH_SCHOOL';
    END IF;

    v_player_id := v_player.id;
    IF v_player.user_id IS NULL THEN
      UPDATE public.players SET user_id = v_request.subject_user_id, updated_at = now()
      WHERE id = v_player_id;
    END IF;

    IF v_request.organization_type = 'club' THEN
      UPDATE public.player_club_affiliations
      SET is_active = false, ended_at = current_date
      WHERE player_id = v_player_id AND is_active = true AND club_id IS DISTINCT FROM v_request.club_id;
      INSERT INTO public.player_club_affiliations (player_id, club_id, is_active, started_at)
      VALUES (v_player_id, v_request.club_id, true, current_date)
      ON CONFLICT (player_id, club_id) DO UPDATE
      SET is_active = true, started_at = current_date, ended_at = NULL;
    END IF;
  END IF;

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.respond_affiliation_request_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_affiliation_request_rpc(uuid, text) TO authenticated, service_role;

COMMIT;
-- DRAFT OFFLINE: explicit pending, verified, and rejected organization states.
-- Apply only through the approved Lovable/database workflow.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.verify_entity_rpc(text,uuid,boolean,text)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: organization or authorization objects are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('schools', 'id'),
      ('schools', 'name'),
      ('schools', 'kabupaten_kota_id'),
      ('schools', 'npsn'),
      ('schools', 'address'),
      ('schools', 'phone'),
      ('schools', 'email'),
      ('schools', 'is_verified'),
      ('schools', 'verification_notes'),
      ('schools', 'created_at'),
      ('schools', 'updated_at'),
      ('clubs', 'id'),
      ('clubs', 'name'),
      ('clubs', 'kabupaten_kota_id'),
      ('clubs', 'code'),
      ('clubs', 'address'),
      ('clubs', 'phone'),
      ('clubs', 'email'),
      ('clubs', 'is_verified'),
      ('clubs', 'verification_notes'),
      ('clubs', 'created_at'),
      ('clubs', 'updated_at')
    ) AS required_columns(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual_columns
      ON actual_columns.table_schema = 'public'
      AND actual_columns.table_name = required_columns.table_name
      AND actual_columns.column_name = required_columns.column_name
    WHERE actual_columns.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required organization columns are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.schools'::regclass
      AND tgname = 'protect_school_verification_columns'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.clubs'::regclass
      AND tgname = 'protect_club_verification_columns'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Preflight failed: organization verification protection triggers are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('schools', 'clubs')
      AND column_name = 'is_verified'
      AND (data_type <> 'boolean' OR is_nullable <> 'NO')
  ) THEN
    RAISE EXCEPTION 'Preflight failed: is_verified must be a non-null boolean';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('schools', 'clubs')
      AND column_name = 'verification_status'
      AND data_type <> 'text'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing verification_status columns must be text';
  END IF;
END;
$$;

ALTER TABLE public.schools ADD COLUMN IF NOT EXISTS verification_status text;
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS verification_status text;

UPDATE public.schools
SET verification_status = CASE
  WHEN is_verified THEN 'verified'
  WHEN verification_status = 'rejected' THEN 'rejected'
  ELSE 'pending'
END
WHERE verification_status IS NULL
  OR verification_status NOT IN ('pending', 'verified', 'rejected')
  OR (is_verified AND verification_status <> 'verified')
  OR (NOT is_verified AND verification_status = 'verified');

UPDATE public.clubs
SET verification_status = CASE
  WHEN is_verified THEN 'verified'
  WHEN verification_status = 'rejected' THEN 'rejected'
  ELSE 'pending'
END
WHERE verification_status IS NULL
  OR verification_status NOT IN ('pending', 'verified', 'rejected')
  OR (is_verified AND verification_status <> 'verified')
  OR (NOT is_verified AND verification_status = 'verified');

ALTER TABLE public.schools
  ALTER COLUMN verification_status SET DEFAULT 'pending',
  ALTER COLUMN verification_status SET NOT NULL;
ALTER TABLE public.clubs
  ALTER COLUMN verification_status SET DEFAULT 'pending',
  ALTER COLUMN verification_status SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.schools'::regclass
      AND conname = 'schools_verification_status_valid'
  ) THEN
    ALTER TABLE public.schools
      ADD CONSTRAINT schools_verification_status_valid
      CHECK (verification_status IN ('pending', 'verified', 'rejected'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.clubs'::regclass
      AND conname = 'clubs_verification_status_valid'
  ) THEN
    ALTER TABLE public.clubs
      ADD CONSTRAINT clubs_verification_status_valid
      CHECK (verification_status IN ('pending', 'verified', 'rejected'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.schools'::regclass
      AND conname = 'schools_verification_status_matches_boolean'
  ) THEN
    ALTER TABLE public.schools
      ADD CONSTRAINT schools_verification_status_matches_boolean
      CHECK (is_verified = (verification_status = 'verified'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.clubs'::regclass
      AND conname = 'clubs_verification_status_matches_boolean'
  ) THEN
    ALTER TABLE public.clubs
      ADD CONSTRAINT clubs_verification_status_matches_boolean
      CHECK (is_verified = (verification_status = 'verified'));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_school_verification_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (OLD.is_verified IS DISTINCT FROM NEW.is_verified
      OR OLD.verification_status IS DISTINCT FROM NEW.verification_status
      OR OLD.verification_notes IS DISTINCT FROM NEW.verification_notes)
    AND NOT (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(NEW.kabupaten_kota_id, (SELECT auth.uid())))
    )
  THEN
    RAISE EXCEPTION 'Only AFP administrators may change school verification fields';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_club_verification_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (OLD.is_verified IS DISTINCT FROM NEW.is_verified
      OR OLD.verification_status IS DISTINCT FROM NEW.verification_status
      OR OLD.verification_notes IS DISTINCT FROM NEW.verification_notes)
    AND NOT (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(NEW.kabupaten_kota_id, (SELECT auth.uid())))
    )
  THEN
    RAISE EXCEPTION 'Only AFP administrators may change club verification fields';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_organization_verifications(
  p_entity_type text,
  p_status text,
  p_kabupaten_kota_id uuid DEFAULT NULL
)
RETURNS TABLE(
  id uuid,
  name text,
  kabupaten_kota_id uuid,
  npsn text,
  code text,
  address text,
  phone text,
  email text,
  verification_notes text,
  created_at timestamptz,
  verification_status text
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  IF NOT (public.is_admin_provinsi(caller)
    OR public.has_role(caller, 'admin_kab_kota'::public.app_role)) THEN
    RAISE EXCEPTION 'Only organization administrators may read verifications';
  END IF;

  IF p_entity_type IS NULL OR p_entity_type NOT IN ('school', 'club') THEN
    RAISE EXCEPTION 'Invalid entity type';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('pending', 'rejected') THEN
    RAISE EXCEPTION 'Invalid organization verification status';
  END IF;

  IF p_kabupaten_kota_id IS NOT NULL
    AND NOT public.is_admin_provinsi(caller)
    AND NOT public.is_same_region(p_kabupaten_kota_id, caller) THEN
    RAISE EXCEPTION 'Admin Kab/Kota may only read its own region';
  END IF;

  IF p_entity_type = 'school' THEN
    RETURN QUERY
    SELECT
      school.id,
      school.name::text,
      school.kabupaten_kota_id,
      school.npsn::text,
      NULL::text,
      school.address::text,
      school.phone::text,
      school.email::text,
      school.verification_notes::text,
      school.created_at,
      school.verification_status::text
    FROM public.schools AS school
    WHERE school.verification_status = p_status
      AND (public.is_admin_provinsi(caller)
        OR public.is_same_region(school.kabupaten_kota_id, caller))
      AND (p_kabupaten_kota_id IS NULL OR school.kabupaten_kota_id = p_kabupaten_kota_id)
    ORDER BY school.created_at DESC;
  ELSE
    RETURN QUERY
    SELECT
      club.id,
      club.name::text,
      club.kabupaten_kota_id,
      NULL::text,
      club.code::text,
      club.address::text,
      club.phone::text,
      club.email::text,
      club.verification_notes::text,
      club.created_at,
      club.verification_status::text
    FROM public.clubs AS club
    WHERE club.verification_status = p_status
      AND (public.is_admin_provinsi(caller)
        OR public.is_same_region(club.kabupaten_kota_id, caller))
      AND (p_kabupaten_kota_id IS NULL OR club.kabupaten_kota_id = p_kabupaten_kota_id)
    ORDER BY club.created_at DESC;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pending_organization_verifications(
  p_entity_type text,
  p_kabupaten_kota_id uuid DEFAULT NULL
)
RETURNS TABLE(
  id uuid,
  name text,
  kabupaten_kota_id uuid,
  npsn text,
  code text,
  address text,
  phone text,
  email text,
  verification_notes text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT
    verification.id,
    verification.name,
    verification.kabupaten_kota_id,
    verification.npsn,
    verification.code,
    verification.address,
    verification.phone,
    verification.email,
    verification.verification_notes,
    verification.created_at
  FROM public.get_organization_verifications(
    p_entity_type,
    'pending',
    p_kabupaten_kota_id
  ) AS verification;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_entity_verification_status(
  p_entity_type text,
  p_entity_id uuid,
  p_status text,
  p_notes text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  entity_region uuid;
  caller uuid := (SELECT auth.uid());
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_entity_type IS NULL OR p_entity_type NOT IN ('school', 'club') THEN
    RAISE EXCEPTION 'Invalid entity type';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('pending', 'verified', 'rejected') THEN
    RAISE EXCEPTION 'Invalid organization verification status';
  END IF;

  IF p_entity_type = 'school' THEN
    SELECT school.kabupaten_kota_id INTO entity_region
    FROM public.schools AS school
    WHERE school.id = p_entity_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'School not found'; END IF;
  ELSE
    SELECT club.kabupaten_kota_id INTO entity_region
    FROM public.clubs AS club
    WHERE club.id = p_entity_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Club not found'; END IF;
  END IF;

  IF NOT (public.is_admin_provinsi(caller) OR
    (public.has_role(caller, 'admin_kab_kota'::public.app_role)
     AND public.is_same_region(entity_region, caller))) THEN
    RAISE EXCEPTION 'Not authorized to verify this organization';
  END IF;

  IF p_entity_type = 'school' THEN
    UPDATE public.schools
    SET verification_status = p_status,
        is_verified = p_status = 'verified',
        verification_notes = NULLIF(btrim(p_notes), ''),
        updated_at = now()
    WHERE id = p_entity_id;
  ELSE
    UPDATE public.clubs
    SET verification_status = p_status,
        is_verified = p_status = 'verified',
        verification_notes = NULLIF(btrim(p_notes), ''),
        updated_at = now()
    WHERE id = p_entity_id;
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_entity_rpc(
  p_entity_type text,
  p_entity_id uuid,
  p_is_verified boolean,
  p_notes text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_is_verified IS NULL THEN RAISE EXCEPTION 'Verification decision is required'; END IF;

  RETURN public.set_entity_verification_status(
    p_entity_type,
    p_entity_id,
    CASE WHEN p_is_verified THEN 'verified' ELSE 'rejected' END,
    p_notes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_organization_verifications(text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_organization_verifications(text,text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_pending_organization_verifications(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_organization_verifications(text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.set_entity_verification_status(text,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_entity_verification_status(text,uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.verify_entity_rpc(text,uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_entity_rpc(text,uuid,boolean,text) TO authenticated;

COMMIT;
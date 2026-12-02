-- DRAFT OFFLINE: production RPC fix; apply only through the approved Lovable/database workflow.
-- Renames PL/pgSQL result variables that collide with school_id/club_id table columns.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regprocedure('public.register_school_rpc(text,text,uuid,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: register_school_rpc(text,text,uuid,text,text,text) is missing';
  END IF;
  IF to_regprocedure('public.register_club_rpc(text,text,uuid,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: register_club_rpc(text,text,uuid,text,text,text) is missing';
  END IF;
  IF to_regclass('public.school_managers') IS NULL OR to_regclass('public.club_managers') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: organization manager tables are missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.register_school_rpc(
  p_name text,
  p_npsn text,
  p_kabupaten_kota_id uuid,
  p_address text,
  p_phone text,
  p_email text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_school_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF btrim(p_name) = '' THEN RAISE EXCEPTION 'School name is required'; END IF;
  IF p_npsn IS NOT NULL AND NOT p_npsn ~ '^\d{8}$' THEN RAISE EXCEPTION 'NPSN must contain exactly 8 digits'; END IF;

  INSERT INTO public.schools (name, npsn, kabupaten_kota_id, owner_user_id, is_verified, address, phone, email)
  VALUES (btrim(p_name), NULLIF(btrim(p_npsn), ''), p_kabupaten_kota_id, (SELECT auth.uid()), false,
          NULLIF(btrim(p_address), ''), NULLIF(btrim(p_phone), ''), NULLIF(btrim(p_email), ''))
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_school_id;

  IF v_school_id IS NULL THEN RAISE EXCEPTION 'School name or NPSN is already registered'; END IF;

  INSERT INTO public.school_managers (school_id, user_id, is_active)
  VALUES (v_school_id, (SELECT auth.uid()), true)
  ON CONFLICT (school_id, user_id) DO UPDATE SET is_active = true;

  RETURN v_school_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.register_club_rpc(
  p_name text,
  p_code text,
  p_kabupaten_kota_id uuid,
  p_address text,
  p_phone text,
  p_email text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_club_id uuid;
  normalized_code text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF btrim(p_name) = '' THEN RAISE EXCEPTION 'Club name is required'; END IF;
  normalized_code := upper(regexp_replace(btrim(p_code), '\\s+', '-', 'g'));
  IF normalized_code = '' OR NOT normalized_code ~ '^[A-Z0-9][A-Z0-9-]{2,49}$'
  THEN RAISE EXCEPTION 'Club code must contain 3-50 uppercase alphanumeric characters or hyphen'; END IF;

  INSERT INTO public.clubs (name, code, kabupaten_kota_id, owner_user_id, is_verified, address, phone, email)
  VALUES (btrim(p_name), normalized_code, p_kabupaten_kota_id, (SELECT auth.uid()), false,
          NULLIF(btrim(p_address), ''), NULLIF(btrim(p_phone), ''), NULLIF(btrim(p_email), ''))
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_club_id;

  IF v_club_id IS NULL THEN RAISE EXCEPTION 'Club name or code is already registered'; END IF;

  INSERT INTO public.club_managers (club_id, user_id, is_active)
  VALUES (v_club_id, (SELECT auth.uid()), true)
  ON CONFLICT (club_id, user_id) DO UPDATE SET is_active = true;

  RETURN v_club_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_school_rpc(text,text,uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_school_rpc(text,text,uuid,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.register_club_rpc(text,text,uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_club_rpc(text,text,uuid,text,text,text) TO authenticated;

COMMIT;
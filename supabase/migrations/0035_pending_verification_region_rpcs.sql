-- DRAFT OFFLINE: centralized pending club, school, and player verification RPCs.
-- Apply only through the approved Lovable/database workflow.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regtype('public.player_verification_status') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: organization, player, or authorization objects are missing';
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
DECLARE
  caller uuid := (SELECT auth.uid());
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  IF NOT (public.is_admin_provinsi(caller)
    OR public.has_role(caller, 'admin_kab_kota'::public.app_role)) THEN
    RAISE EXCEPTION 'Only organization administrators may read pending verifications';
  END IF;

  IF p_entity_type NOT IN ('school', 'club') THEN
    RAISE EXCEPTION 'Invalid entity type';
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
      school.created_at
    FROM public.schools AS school
    WHERE school.is_verified = false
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
      club.created_at
    FROM public.clubs AS club
    WHERE club.is_verified = false
      AND (public.is_admin_provinsi(caller)
        OR public.is_same_region(club.kabupaten_kota_id, caller))
      AND (p_kabupaten_kota_id IS NULL OR club.kabupaten_kota_id = p_kabupaten_kota_id)
    ORDER BY club.created_at DESC;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pending_player_verifications(
  p_status text DEFAULT 'pending',
  p_kabupaten_kota_id uuid DEFAULT NULL,
  p_tier text DEFAULT NULL
)
RETURNS TABLE(
  id uuid,
  player_id_number text,
  full_name text,
  nik text,
  kabupaten_kota_id uuid,
  verification_status text,
  is_verified boolean,
  date_of_birth date,
  photo_url text,
  created_at timestamptz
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
    RAISE EXCEPTION 'Only regional administrators may read pending players';
  END IF;

  IF p_status NOT IN ('pending', 'verified', 'rejected', 'suspended') THEN
    RAISE EXCEPTION 'Invalid player verification status';
  END IF;

  IF p_kabupaten_kota_id IS NOT NULL
    AND NOT public.is_admin_provinsi(caller)
    AND NOT public.is_same_region(p_kabupaten_kota_id, caller) THEN
    RAISE EXCEPTION 'Admin Kab/Kota may only read its own region';
  END IF;

  RETURN QUERY
  SELECT
    player.id,
    player.player_id_number::text,
    player.full_name::text,
    player.nik::text,
    player.kabupaten_kota_id,
    player.verification_status::text,
    player.is_verified,
    player.date_of_birth,
    player.photo_url,
    player.created_at
  FROM public.players AS player
  WHERE player.verification_status = p_status::public.player_verification_status
    AND (public.is_admin_provinsi(caller)
      OR public.is_same_region(player.kabupaten_kota_id, caller))
    AND (p_kabupaten_kota_id IS NULL OR player.kabupaten_kota_id = p_kabupaten_kota_id)
    AND (
      p_tier IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.player_academic_history AS history
        WHERE history.player_id = player.id
          AND history.is_current = true
          AND history.tier::text = p_tier
      )
    )
  ORDER BY player.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_pending_organization_verifications(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_organization_verifications(text,uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_pending_player_verifications(text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_player_verifications(text,uuid,text) TO authenticated;

COMMIT;

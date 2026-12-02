-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0029 organization entities and player identity objects.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required organization, role, profile, or region tables are missing';
  END IF;
END;
$$;

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'manajer_klub';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'official_sekolah';

COMMIT;

BEGIN;

CREATE OR REPLACE FUNCTION public.approve_registration(_user_id uuid, _role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_email text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF _role NOT IN ('wasit', 'panitia', 'manajer_klub', 'official_sekolah')
  THEN RAISE EXCEPTION 'INVALID_ROLE: %', _role; END IF;
  IF NOT public.can_approve_registration(v_actor, _user_id)
  THEN RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE'; END IF;

  SELECT email INTO v_email FROM public.profiles WHERE id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  UPDATE public.profiles
  SET registration_status = 'approved',
      requested_role = _role,
      rejected_reason = NULL,
      approved_at = now(),
      approved_by = v_actor,
      updated_at = now()
  WHERE id = _user_id;

  DELETE FROM public.user_roles WHERE user_id = _user_id AND role IS NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role::public.app_role
  ) THEN
    INSERT INTO public.user_roles (user_id, email, role)
    VALUES (_user_id, v_email, _role::public.app_role);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_registration(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_registration(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_organization_summary_rpc()
RETURNS TABLE(
  entity_type text,
  entity_id uuid,
  name text,
  kabupaten_kota_id uuid,
  region_name text,
  logo_url text,
  address text,
  phone text,
  email text,
  npsn text,
  code text,
  legal_doc_url text,
  is_verified boolean,
  verification_notes text,
  total_players bigint,
  verified_players bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  RETURN QUERY
  SELECT
    'club'::text,
    club.id,
    club.name::text,
    club.kabupaten_kota_id,
    region.name::text,
    club.logo_url,
    club.address,
    club.phone,
    club.email,
    NULL::text,
    club.code::text,
    club.legal_doc_url,
    club.is_verified,
    club.verification_notes,
    (SELECT count(*) FROM public.player_club_affiliations affiliation
     WHERE affiliation.club_id = club.id AND affiliation.is_active = true),
    (SELECT count(*) FROM public.player_club_affiliations affiliation
     JOIN public.players player ON player.id = affiliation.player_id
     WHERE affiliation.club_id = club.id
       AND affiliation.is_active = true
       AND player.is_verified = true)
  FROM public.clubs club
  LEFT JOIN public.kabupaten_kota region ON region.id = club.kabupaten_kota_id
  WHERE EXISTS (
    SELECT 1 FROM public.club_managers manager
    WHERE manager.club_id = club.id
      AND manager.user_id = caller
      AND manager.is_active = true
  )
     OR club.owner_user_id = caller
  LIMIT 1;

  RETURN QUERY
  SELECT
    'school'::text,
    school.id,
    school.name::text,
    school.kabupaten_kota_id,
    region.name::text,
    school.logo_url,
    school.address,
    school.phone,
    school.email,
    school.npsn::text,
    NULL::text,
    NULL::text,
    school.is_verified,
    school.verification_notes,
    (SELECT count(*) FROM public.player_academic_history history
     JOIN public.players player ON player.id = history.player_id
     WHERE history.school_id = school.id
       AND history.is_current = true),
    (SELECT count(*) FROM public.player_academic_history history
     JOIN public.players player ON player.id = history.player_id
     WHERE history.school_id = school.id
       AND history.is_current = true
       AND player.is_verified = true)
  FROM public.schools school
  LEFT JOIN public.kabupaten_kota region ON region.id = school.kabupaten_kota_id
  WHERE EXISTS (
    SELECT 1 FROM public.school_managers manager
    WHERE manager.school_id = school.id
      AND manager.user_id = caller
      AND manager.is_active = true
  )
     OR school.owner_user_id = caller
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_organization_summary_rpc() TO authenticated;

DROP POLICY IF EXISTS "Organization managers read own registered players" ON public.players;
CREATE POLICY "Organization managers read own registered players"
ON public.players FOR SELECT TO authenticated
USING (
  created_by = (SELECT auth.uid())
  AND (
    public.has_role((SELECT auth.uid()), 'manajer_klub'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'official_sekolah'::public.app_role)
  )
);

DROP POLICY IF EXISTS "Organization managers create pending players" ON public.players;
CREATE POLICY "Organization managers create pending players"
ON public.players FOR INSERT TO authenticated
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND verification_status = 'pending'
  AND is_verified = false
  AND (
    (public.has_role((SELECT auth.uid()), 'manajer_klub'::public.app_role)
     AND EXISTS (
       SELECT 1 FROM public.club_managers manager
       WHERE manager.user_id = (SELECT auth.uid()) AND manager.is_active = true
     ))
    OR
    (public.has_role((SELECT auth.uid()), 'official_sekolah'::public.app_role)
     AND EXISTS (
       SELECT 1 FROM public.school_managers manager
       WHERE manager.user_id = (SELECT auth.uid()) AND manager.is_active = true
     ))
  )
);

GRANT SELECT, INSERT ON TABLE public.players TO authenticated;

CREATE OR REPLACE FUNCTION player_private.can_access_player(p_player_id uuid, p_include_uploader boolean DEFAULT true)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.players player_row
      WHERE player_row.id = p_player_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND player_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
          OR (
            p_include_uploader
            AND player_row.created_by = (SELECT auth.uid())
            AND (
              public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
              OR public.has_role((SELECT auth.uid()), 'manajer_klub'::public.app_role)
              OR public.has_role((SELECT auth.uid()), 'official_sekolah'::public.app_role)
            )
          )
        )
    );
$$;

CREATE OR REPLACE FUNCTION player_private.can_edit_player(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.players player_row
      WHERE player_row.id = p_player_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND player_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
          OR (
            player_row.created_by = (SELECT auth.uid())
            AND player_row.is_verified = false
            AND player_row.identity_locked_at IS NULL
            AND (
              public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
              OR public.has_role((SELECT auth.uid()), 'manajer_klub'::public.app_role)
              OR public.has_role((SELECT auth.uid()), 'official_sekolah'::public.app_role)
            )
          )
        )
    );
$$;

DO $$
BEGIN
  IF to_regprocedure('public.get_my_managed_entities_rpc()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.get_my_managed_entities_rpc() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.get_my_managed_entities_rpc() TO authenticated;
  END IF;
END;
$$;

COMMIT;

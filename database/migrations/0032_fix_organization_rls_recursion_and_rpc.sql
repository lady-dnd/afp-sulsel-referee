-- DRAFT OFFLINE: review and approval required before Lovable applies this change.
-- Breaks recursive organization RLS policies and makes anonymous summary calls empty.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regclass('public.player_academic_history') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required organization or player tables are missing';
  END IF;

  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required authorization helpers are missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_school_manager(_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.school_managers AS manager
    WHERE manager.school_id = _school_id
      AND manager.user_id = (SELECT auth.uid())
      AND manager.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_club_manager(_club_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.club_managers AS manager
    WHERE manager.club_id = _club_id
      AND manager.user_id = (SELECT auth.uid())
      AND manager.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_school_owner_or_admin(_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.schools AS school
    WHERE school.id = _school_id
      AND (
        school.owner_user_id = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(school.kabupaten_kota_id, (SELECT auth.uid()))
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_club_owner_or_admin(_club_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clubs AS club
    WHERE club.id = _club_id
      AND (
        club.owner_user_id = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(club.kabupaten_kota_id, (SELECT auth.uid()))
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_school_manager(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_club_manager(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_school_owner_or_admin(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_club_owner_or_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_school_manager(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_club_manager(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_school_owner_or_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_club_owner_or_admin(uuid) TO authenticated;

DROP POLICY IF EXISTS "Organization actors read schools" ON public.schools;
CREATE POLICY "Organization actors read schools"
  ON public.schools FOR SELECT TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR public.is_school_manager(id)
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(kabupaten_kota_id, (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Organization managers read school managers" ON public.school_managers;
CREATE POLICY "Organization managers read school managers"
  ON public.school_managers FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.is_school_owner_or_admin(school_id)
  );

DROP POLICY IF EXISTS "School owners and admins manage managers" ON public.school_managers;
CREATE POLICY "School owners and admins manage managers"
  ON public.school_managers FOR ALL TO authenticated
  USING (public.is_school_owner_or_admin(school_id))
  WITH CHECK (public.is_school_owner_or_admin(school_id));

DROP POLICY IF EXISTS "Organization actors read clubs" ON public.clubs;
CREATE POLICY "Organization actors read clubs"
  ON public.clubs FOR SELECT TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR public.is_club_manager(id)
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(kabupaten_kota_id, (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Organization managers read club managers" ON public.club_managers;
CREATE POLICY "Organization managers read club managers"
  ON public.club_managers FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.is_club_owner_or_admin(club_id)
  );

DROP POLICY IF EXISTS "Club owners and admins manage managers" ON public.club_managers;
CREATE POLICY "Club owners and admins manage managers"
  ON public.club_managers FOR ALL TO authenticated
  USING (public.is_club_owner_or_admin(club_id))
  WITH CHECK (public.is_club_owner_or_admin(club_id));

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
  IF caller IS NULL THEN
    RETURN;
  END IF;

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
    (SELECT count(*) FROM public.player_club_affiliations AS affiliation
     WHERE affiliation.club_id = club.id AND affiliation.is_active = true),
    (SELECT count(*) FROM public.player_club_affiliations AS affiliation
     JOIN public.players AS player ON player.id = affiliation.player_id
     WHERE affiliation.club_id = club.id
       AND affiliation.is_active = true
       AND player.is_verified = true)
  FROM public.clubs AS club
  LEFT JOIN public.kabupaten_kota AS region ON region.id = club.kabupaten_kota_id
  WHERE EXISTS (
    SELECT 1 FROM public.club_managers AS manager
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
    (SELECT count(*) FROM public.player_academic_history AS history
     JOIN public.players AS player ON player.id = history.player_id
     WHERE history.school_id = school.id
       AND history.is_current = true),
    (SELECT count(*) FROM public.player_academic_history AS history
     JOIN public.players AS player ON player.id = history.player_id
     WHERE history.school_id = school.id
       AND history.is_current = true
       AND player.is_verified = true)
  FROM public.schools AS school
  LEFT JOIN public.kabupaten_kota AS region ON region.id = school.kabupaten_kota_id
  WHERE EXISTS (
    SELECT 1 FROM public.school_managers AS manager
    WHERE manager.school_id = school.id
      AND manager.user_id = caller
      AND manager.is_active = true
  )
     OR school.owner_user_id = caller
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_organization_summary_rpc() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_organization_summary_rpc() TO anon, authenticated;

COMMIT;
-- DRAFT OFFLINE: production RPC fix; apply only through the approved Lovable/database workflow.
-- Fixes PostgreSQL 42804 by casting varchar phone/email values to the RPC's text result columns.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  missing_columns text;
BEGIN
  IF to_regprocedure('public.get_my_organization_summary_rpc()') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: prerequisite RPC is missing';
  END IF;

  SELECT string_agg(required.table_name || '.' || required.column_name, ', ')
  INTO missing_columns
  FROM (VALUES
    ('schools', 'phone'),
    ('schools', 'email'),
    ('clubs', 'phone'),
    ('clubs', 'email')
  ) AS required(table_name, column_name)
  LEFT JOIN information_schema.columns AS column_info
    ON column_info.table_schema = 'public'
    AND column_info.table_name = required.table_name
    AND column_info.column_name = required.column_name
  WHERE column_info.column_name IS NULL;

  IF missing_columns IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: required organization contact columns are missing: %', missing_columns;
  END IF;
END;
$$;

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
    club.phone::text,
    club.email::text,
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
    school.phone::text,
    school.email::text,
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
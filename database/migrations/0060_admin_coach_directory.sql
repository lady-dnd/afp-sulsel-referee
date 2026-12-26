BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $migration$
BEGIN
  IF to_regclass('public.tournament_official_directory') IS NULL
    OR to_regclass('public.organization_official_affiliations') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: coach directory dependencies are missing';
  END IF;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.get_admin_coach_directory_rpc(
  p_region_id uuid DEFAULT NULL,
  p_status text DEFAULT 'all',
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_region_id uuid;
  v_status text := coalesce(p_status, 'all');
  v_search text := nullif(pg_catalog.btrim(coalesce(p_search, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_items jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
  ) THEN RAISE EXCEPTION 'Only association administrators may access the coach directory'; END IF;
  IF v_status NOT IN ('all', 'active', 'inactive') THEN
    RAISE EXCEPTION 'Invalid coach directory status';
  END IF;

  IF public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
    AND NOT public.is_admin_provinsi(v_actor) THEN
    v_region_id := public.get_user_kabupaten_kota(v_actor);
    IF v_region_id IS NULL THEN
      RAISE EXCEPTION 'Admin Kab/Kota has no assigned region';
    END IF;
    IF p_region_id IS NOT NULL AND p_region_id <> v_region_id THEN
      RAISE EXCEPTION 'Admin Kab/Kota may only access its own region';
    END IF;
  ELSE
    v_region_id := p_region_id;
  END IF;

  WITH scoped_affiliations AS (
    SELECT
      directory_row.id AS coach_id,
      directory_row.full_name,
      directory_row.phone,
      directory_row.license_type,
      directory_row.license_number,
      directory_row.is_active,
      directory_row.created_at,
      directory_row.updated_at,
      region_row.id AS region_id,
      region_row.name AS region_name,
      coalesce(school_row.name, club_row.name) AS organization_name,
      affiliation_row.role
    FROM public.organization_official_affiliations AS affiliation_row
    JOIN public.tournament_official_directory AS directory_row
      ON directory_row.id = affiliation_row.official_id
    LEFT JOIN public.schools AS school_row
      ON school_row.id = affiliation_row.school_id
    LEFT JOIN public.clubs AS club_row
      ON club_row.id = affiliation_row.club_id
    JOIN public.kabupaten_kota AS region_row
      ON region_row.id = coalesce(school_row.kabupaten_kota_id, club_row.kabupaten_kota_id)
    WHERE affiliation_row.is_active
      AND affiliation_row.role IN ('HEAD_COACH', 'ASSISTANT_COACH')
      AND (v_region_id IS NULL OR region_row.id = v_region_id)
      AND (v_status = 'all' OR directory_row.is_active = (v_status = 'active'))
      AND (
        v_search IS NULL
        OR pg_catalog.strpos(pg_catalog.lower(directory_row.full_name), pg_catalog.lower(v_search)) > 0
        OR pg_catalog.strpos(pg_catalog.lower(directory_row.phone), pg_catalog.lower(v_search)) > 0
        OR pg_catalog.strpos(pg_catalog.lower(coalesce(directory_row.license_type, '')), pg_catalog.lower(v_search)) > 0
        OR pg_catalog.strpos(pg_catalog.lower(coalesce(directory_row.license_number, '')), pg_catalog.lower(v_search)) > 0
      )
  ), grouped_coaches AS (
    SELECT
      coach_id,
      full_name,
      phone,
      license_type,
      license_number,
      is_active,
      created_at,
      updated_at,
      array_agg(DISTINCT region_id ORDER BY region_id) AS region_ids,
      array_agg(DISTINCT region_name ORDER BY region_name) AS regions,
      array_agg(DISTINCT organization_name ORDER BY organization_name) AS organizations,
      array_agg(DISTINCT role ORDER BY role) AS roles
    FROM scoped_affiliations
    GROUP BY
      coach_id, full_name, phone, license_type, license_number, is_active,
      created_at, updated_at
  )
  SELECT count(*) INTO v_total FROM grouped_coaches;

  WITH scoped_affiliations AS (
    SELECT
      directory_row.id AS coach_id,
      directory_row.full_name,
      directory_row.phone,
      directory_row.license_type,
      directory_row.license_number,
      directory_row.is_active,
      directory_row.created_at,
      directory_row.updated_at,
      region_row.id AS region_id,
      region_row.name AS region_name,
      coalesce(school_row.name, club_row.name) AS organization_name,
      affiliation_row.role
    FROM public.organization_official_affiliations AS affiliation_row
    JOIN public.tournament_official_directory AS directory_row
      ON directory_row.id = affiliation_row.official_id
    LEFT JOIN public.schools AS school_row
      ON school_row.id = affiliation_row.school_id
    LEFT JOIN public.clubs AS club_row
      ON club_row.id = affiliation_row.club_id
    JOIN public.kabupaten_kota AS region_row
      ON region_row.id = coalesce(school_row.kabupaten_kota_id, club_row.kabupaten_kota_id)
    WHERE affiliation_row.is_active
      AND affiliation_row.role IN ('HEAD_COACH', 'ASSISTANT_COACH')
      AND (v_region_id IS NULL OR region_row.id = v_region_id)
      AND (v_status = 'all' OR directory_row.is_active = (v_status = 'active'))
      AND (
        v_search IS NULL
        OR pg_catalog.strpos(pg_catalog.lower(directory_row.full_name), pg_catalog.lower(v_search)) > 0
        OR pg_catalog.strpos(pg_catalog.lower(directory_row.phone), pg_catalog.lower(v_search)) > 0
        OR pg_catalog.strpos(pg_catalog.lower(coalesce(directory_row.license_type, '')), pg_catalog.lower(v_search)) > 0
        OR pg_catalog.strpos(pg_catalog.lower(coalesce(directory_row.license_number, '')), pg_catalog.lower(v_search)) > 0
      )
  ), grouped_coaches AS (
    SELECT
      coach_id,
      full_name,
      phone,
      license_type,
      license_number,
      is_active,
      created_at,
      updated_at,
      array_agg(DISTINCT region_id ORDER BY region_id) AS region_ids,
      array_agg(DISTINCT region_name ORDER BY region_name) AS regions,
      array_agg(DISTINCT organization_name ORDER BY organization_name) AS organizations,
      array_agg(DISTINCT role ORDER BY role) AS roles
    FROM scoped_affiliations
    GROUP BY
      coach_id, full_name, phone, license_type, license_number, is_active,
      created_at, updated_at
  )
  SELECT coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', page_row.coach_id,
        'full_name', page_row.full_name,
        'phone', page_row.phone,
        'license_type', page_row.license_type,
        'license_number', page_row.license_number,
        'is_active', page_row.is_active,
        'created_at', page_row.created_at,
        'updated_at', page_row.updated_at,
        'region_ids', page_row.region_ids,
        'regions', page_row.regions,
        'organizations', page_row.organizations,
        'roles', page_row.roles
      ) ORDER BY pg_catalog.lower(page_row.full_name), page_row.coach_id
    ), '[]'::jsonb
  ) INTO v_items
  FROM (
    SELECT *
    FROM grouped_coaches
    ORDER BY pg_catalog.lower(full_name), coach_id
    LIMIT v_limit OFFSET v_offset
  ) AS page_row;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_coach_directory_rpc(uuid, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_coach_directory_rpc(uuid, text, text, integer, integer) TO authenticated;

COMMIT;